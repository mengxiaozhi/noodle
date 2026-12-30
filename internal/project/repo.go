// Package project handles operations confined to the active local checkout.
package project

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"unicode/utf8"
)

var (
	ErrConflict    = errors.New("changed")
	ErrUnavailable = errors.New("unavailable")
	ErrRestricted  = errors.New("restricted")
	ErrLarge       = errors.New("tooLarge")
	ErrBinary      = errors.New("binary")
	ErrBusy        = errors.New("busy")
)

const limit = 1 << 20

type Project struct {
	dir      string
	original fs.FileInfo
	mu       sync.Mutex
}

func New(dir string) *Project {
	p := &Project{}
	if dir != "" {
		full, err := filepath.Abs(dir)
		if err == nil {
			p.dir, _ = filepath.EvalSymlinks(full)
			p.original, _ = os.Stat(p.dir)
		}
	}
	return p
}

func (p *Project) root() (*os.Root, error) {
	st, err := os.Stat(p.dir)
	if err != nil || p.original == nil || !os.SameFile(p.original, st) {
		return nil, ErrUnavailable
	}
	return os.OpenRoot(p.dir)
}

func allowed(path string) bool {
	if !fs.ValidPath(path) || path == "." || strings.ContainsAny(path, "\\:\x00") || !filepath.IsLocal(filepath.FromSlash(path)) {
		return false
	}
	for _, part := range strings.Split(strings.ToLower(path), "/") {
		switch part {
		case ".git", ".noodle", ".worktrees", ".codex", ".agents", ".claude", ".ssh", ".aws", ".gnupg", "node_modules", ".npmrc", ".netrc", ".git-credentials", "id_rsa", "id_ed25519":
			return false
		}
		if strings.HasPrefix(part, ".env") || strings.HasSuffix(part, ".pem") || strings.HasSuffix(part, ".key") || strings.HasSuffix(part, ".p12") {
			return false
		}
	}
	return true
}

// file reads regular files only. Never follow a checkout's links into another tree.
func file(root *os.Root, path string) ([]byte, fs.FileMode, error) {
	if !allowed(path) {
		return nil, 0, ErrRestricted
	}
	prefix := "."
	for _, part := range strings.Split(path, "/") {
		prefix = filepath.Join(prefix, part)
		info, err := root.Lstat(prefix)
		if err != nil {
			return nil, 0, err
		}
		if info.Mode()&os.ModeSymlink != 0 || (prefix != filepath.FromSlash(path) && !info.IsDir()) {
			return nil, 0, ErrRestricted
		}
		if prefix == filepath.FromSlash(path) && !info.Mode().IsRegular() {
			return nil, 0, ErrRestricted
		}
	}
	f, err := root.Open(filepath.FromSlash(path))
	if err != nil {
		return nil, 0, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() {
		return nil, 0, ErrRestricted
	}
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if len(b) > limit {
		return nil, 0, ErrLarge
	}
	return b, st.Mode().Perm(), err
}

func version(parts ...[]byte) string {
	h := sha256.New()
	for _, part := range parts {
		fmt.Fprintf(h, "%d:", len(part))
		h.Write(part)
	}
	return fmt.Sprintf("%x", h.Sum(nil))
}

type output struct {
	data     bytes.Buffer
	overflow bool
}

func (b *output) Write(v []byte) (int, error) {
	if len(v)+b.data.Len() > limit {
		b.overflow = true
		return 0, ErrLarge
	}
	return b.data.Write(v)
}

// Fixed Git arguments, no parent process repository overrides or optional index writes.
func (p *Project) run(ctx context.Context, index string, input []byte, args ...string) (string, error) {
	fixed := []string{"--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=" + os.DevNull, "-c", "core.quotePath=false"}
	cmd := exec.CommandContext(ctx, "git", append(fixed, args...)...)
	cmd.Dir = p.dir
	cmd.Env = []string{"GIT_TERMINAL_PROMPT=0", "GIT_NO_LAZY_FETCH=1", "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=" + os.DevNull, "LC_ALL=C"}
	for _, k := range []string{"PATH", "SYSTEMROOT", "TMPDIR", "TEMP", "TMP"} {
		if v := os.Getenv(k); v != "" {
			cmd.Env = append(cmd.Env, k+"="+v)
		}
	}
	if index != "" {
		cmd.Env = append(cmd.Env, "GIT_INDEX_FILE="+index)
	}
	cmd.Stdin = bytes.NewReader(input)
	var buf output
	cmd.Stdout = &buf
	err := cmd.Run()
	if buf.overflow {
		return "", ErrLarge
	}
	if err != nil {
		return "", err
	}
	return buf.data.String(), nil
}

func (p *Project) git(ctx context.Context, args ...string) (string, error) {
	return p.run(ctx, "", nil, args...)
}

func (p *Project) checkout(ctx context.Context) error {
	root, err := p.root()
	if err != nil {
		return err
	}
	defer root.Close()
	info, err := root.Lstat(".git")
	if err != nil || (!info.IsDir() && !info.Mode().IsRegular()) {
		return ErrUnavailable
	}
	path, err := p.git(ctx, "rev-parse", "--show-toplevel")
	if err != nil || filepath.Clean(strings.TrimSuffix(path, "\n")) != p.dir {
		return ErrUnavailable
	}
	return nil
}

type Change struct {
	Path      string `json:"path"`
	Index     string `json:"index"`
	Work      string `json:"work"`
	Protected bool   `json:"protected"`
}
type Commit struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Author string `json:"author"`
	Date   string `json:"date"`
}
type Overview struct {
	Branch   string   `json:"branch"`
	Branches []string `json:"branches"`
	History  []Commit `json:"history"`
	Changes  []Change `json:"changes"`
}

func (p *Project) head(ctx context.Context) (string, error) {
	value, err := p.git(ctx, "rev-parse", "--verify", "HEAD")
	if err == nil {
		return strings.TrimSpace(value), nil
	}
	ref, refErr := p.git(ctx, "symbolic-ref", "HEAD")
	if refErr != nil {
		return "", err
	}
	_, check := p.git(ctx, "show-ref", "--verify", "--quiet", strings.TrimSpace(ref))
	var exit *exec.ExitError
	if errors.As(check, &exit) && exit.ExitCode() == 1 {
		return "", nil
	}
	return "", err
}

func (p *Project) Overview(ctx context.Context) (Overview, error) {
	v := Overview{Branches: []string{}, History: []Commit{}, Changes: []Change{}}
	if err := p.checkout(ctx); err != nil {
		return v, err
	}
	head, err := p.head(ctx)
	if err != nil {
		return v, err
	}
	branch, err := p.git(ctx, "symbolic-ref", "--short", "HEAD")
	if err != nil && len(head) >= 8 {
		branch = "HEAD · " + head[:8]
	}
	v.Branch = strings.TrimSpace(branch)
	branches, err := p.git(ctx, "for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", "refs/heads", "refs/remotes")
	if err != nil {
		return v, err
	}
	for _, name := range strings.Fields(branches) {
		v.Branches = append(v.Branches, name)
	}
	if head != "" {
		history, err := p.git(ctx, "log", "--no-show-signature", "--max-count=60", "-z", "--format=%H%x00%an%x00%aI%x00%s", head, "--")
		if err != nil {
			return v, err
		}
		fields := strings.Split(history, "\x00")
		for len(fields) >= 4 {
			v.History = append(v.History, Commit{fields[0], fields[3], fields[1], fields[2]})
			fields = fields[4:]
		}
	}
	raw, err := p.git(ctx, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--ignore-submodules=all")
	if err != nil {
		return v, err
	}
	for _, item := range strings.Split(raw, "\x00") {
		if len(item) < 4 || !utf8.ValidString(item) {
			continue
		}
		code := item[:2]
		if code == "??" {
			code = " ?"
		}
		v.Changes = append(v.Changes, Change{item[3:], strings.TrimSpace(code[:1]), strings.TrimSpace(code[1:2]), !allowed(item[3:])})
	}
	return v, nil
}
