package project

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf8"
)

type Preview struct {
	Diff     string `json:"diff"`
	Editable bool   `json:"editable"`
	Version  string `json:"version"`
}
type Selection struct {
	Path    string `json:"path"`
	Staged  bool   `json:"staged"`
	Version string `json:"version"`
}
type state struct {
	body              []byte
	mode              fs.FileMode
	head, token, code string
}

func (p *Project) inspect(ctx context.Context, s Selection) (state, error) {
	var v state
	if !allowed(s.Path) {
		return v, ErrRestricted
	}
	root, err := p.root()
	if err != nil {
		return v, err
	}
	defer root.Close()
	v.body, v.mode, err = file(root, s.Path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return v, err
	}
	if errors.Is(err, fs.ErrNotExist) {
		v.body = nil
		v.mode = 0
	}
	v.head, err = p.head(ctx)
	if err != nil {
		return v, err
	}
	raw, err := p.git(ctx, "status", "--porcelain=v1", "--no-renames", "--untracked-files=all", "-z", "--", s.Path)
	if err != nil {
		return v, err
	}
	if len(raw) < 4 || raw[3:] != s.Path+"\x00" {
		return v, ErrConflict
	}
	v.code = raw[:2]
	if strings.Contains(v.code, "U") || v.code == "AA" || v.code == "DD" {
		return v, ErrRestricted
	}
	if s.Staged && !strings.ContainsAny(v.code[:1], "AMD") || !s.Staged && !strings.ContainsAny(v.code[1:], "MD?") {
		return v, ErrConflict
	}
	index, err := p.git(ctx, "ls-files", "--stage", "-z", "--", s.Path)
	if err != nil {
		return v, err
	}
	if index != "" && !strings.HasPrefix(index, "100") {
		return v, ErrRestricted
	}
	attrs, err := p.git(ctx, "check-attr", "-z", "filter", "--", s.Path)
	if err != nil || !strings.HasSuffix(attrs, "\x00unspecified\x00") {
		return v, ErrRestricted
	}
	v.token = version([]byte(v.head), []byte(index), []byte(v.code), []byte(v.mode.String()), v.body, []byte(strconv.FormatBool(s.Staged)))
	return v, nil
}

func (p *Project) Preview(ctx context.Context, s Selection) (Preview, error) {
	if err := p.checkout(ctx); err != nil {
		return Preview{}, err
	}
	v, err := p.inspect(ctx, s)
	if err != nil {
		return Preview{}, err
	}
	var patch string
	if v.code == "??" {
		if !utf8.Valid(v.body) || strings.ContainsRune(string(v.body), 0) {
			return Preview{}, ErrBinary
		}
		if len(v.body) > 0 {
			patch = "+" + strings.ReplaceAll(strings.TrimSuffix(string(v.body), "\n"), "\n", "\n+")
		}
	} else {
		args := []string{"diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"}
		if s.Staged {
			args = append(args, "--cached")
		}
		patch, err = p.git(ctx, append(args, "--", s.Path)...)
		if err != nil {
			return Preview{}, err
		}
		if !utf8.ValidString(patch) || strings.Contains(patch, "\nBinary files ") {
			return Preview{}, ErrBinary
		}
	}
	again, err := p.inspect(ctx, s)
	if err != nil || again.token != v.token {
		return Preview{}, ErrConflict
	}
	return Preview{Diff: patch, Version: v.token, Editable: v.body != nil && utf8.Valid(v.body) && !strings.ContainsRune(string(v.body), 0)}, nil
}

// Change holds the linked worktree's own Git lock. Build a temporary index from
// the existing one, then publish it only if the preview still matches.
func (p *Project) Change(ctx context.Context, s Selection) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.checkout(ctx); err != nil {
		return err
	}
	index, err := p.git(ctx, "rev-parse", "--path-format=absolute", "--git-path", "index")
	if err != nil {
		return err
	}
	index = strings.TrimSuffix(index, "\n")
	lock, err := os.OpenFile(index+".lock", os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0666)
	if err != nil {
		return ErrBusy
	}
	defer func() {
		if lock != nil {
			lock.Close()
			os.Remove(index + ".lock")
		}
	}()
	v, err := p.inspect(ctx, s)
	if err != nil {
		return err
	}
	if v.token != s.Version {
		return ErrConflict
	}
	original, err := os.ReadFile(index)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(index), "noodle-index-*")
	if err != nil {
		return err
	}
	temp := tmp.Name()
	defer os.Remove(temp)
	if _, err = tmp.Write(original); err != nil {
		tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	if len(original) == 0 {
		if err = os.Remove(temp); err != nil {
			return err
		}
		if _, err = p.run(ctx, temp, nil, "read-tree", "--empty"); err != nil {
			return err
		}
	}
	if s.Staged && v.head != "" {
		_, err = p.run(ctx, temp, nil, "reset", "-q", v.head, "--", s.Path)
	} else if s.Staged || v.body == nil {
		_, err = p.run(ctx, temp, nil, "update-index", "--force-remove", "--", s.Path)
	} else {
		var oid string
		oid, err = p.run(ctx, temp, v.body, "hash-object", "-w", "--path="+s.Path, "--stdin")
		if err == nil {
			mode := "100644"
			if v.mode&0100 != 0 {
				mode = "100755"
			}
			_, err = p.run(ctx, temp, nil, "update-index", "--add", "--cacheinfo", mode, strings.TrimSpace(oid), s.Path)
		}
	}
	if err != nil {
		return err
	}
	next, err := os.ReadFile(temp)
	if err != nil {
		return err
	}
	if _, err = lock.Write(next); err != nil {
		return err
	}
	if err = lock.Close(); err != nil {
		return err
	}
	current, err := p.inspect(ctx, s)
	if err != nil || current.token != v.token {
		return ErrConflict
	}
	if err = os.Rename(index+".lock", index); err != nil {
		return err
	}
	lock = nil
	return nil
}
