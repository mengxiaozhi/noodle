package project

import (
	"context"
	"crypto/rand"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)

type Document struct {
	Path    string `json:"path"`
	Content string `json:"content"`
	Version string `json:"version"`
}

func (p *Project) Files(ctx context.Context) ([]string, error) {
	if err := p.checkout(ctx); err != nil {
		return nil, err
	}
	raw, err := p.git(ctx, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate")
	if err != nil {
		return nil, err
	}
	root, err := p.root()
	if err != nil {
		return nil, err
	}
	defer root.Close()
	names := []string{}
	for _, name := range strings.Split(raw, "\x00") {
		if !allowed(name) {
			continue
		}
		if st, err := root.Lstat(filepath.FromSlash(name)); err == nil && st.Mode().IsRegular() {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	return names, nil
}

func (p *Project) document(ctx context.Context, root *os.Root, path string) (Document, fs.FileMode, error) {
	var d Document
	if !allowed(path) {
		return d, 0, ErrRestricted
	}
	raw, err := p.git(ctx, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate", "--", path)
	if err != nil || raw != path+"\x00" {
		return d, 0, ErrRestricted
	}
	b, mode, err := file(root, path)
	if err != nil {
		return d, 0, err
	}
	if !utf8.Valid(b) || strings.ContainsRune(string(b), 0) {
		return d, 0, ErrBinary
	}
	return Document{path, string(b), version([]byte(path), []byte(mode.String()), b)}, mode, nil
}

func (p *Project) Read(ctx context.Context, path string) (Document, error) {
	if err := p.checkout(ctx); err != nil {
		return Document{}, err
	}
	root, err := p.root()
	if err != nil {
		return Document{}, err
	}
	defer root.Close()
	d, _, err := p.document(ctx, root, path)
	return d, err
}

func (p *Project) Save(ctx context.Context, d Document) (Document, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(d.Content) > limit {
		return Document{}, ErrLarge
	}
	if !utf8.ValidString(d.Content) || strings.ContainsRune(d.Content, 0) {
		return Document{}, ErrBinary
	}
	if err := p.checkout(ctx); err != nil {
		return Document{}, err
	}
	root, err := p.root()
	if err != nil {
		return Document{}, err
	}
	defer root.Close()
	current, mode, err := p.document(ctx, root, d.Path)
	if err != nil {
		return Document{}, err
	}
	if current.Version != d.Version {
		return Document{}, ErrConflict
	}
	if mode&0200 == 0 {
		return Document{}, ErrRestricted
	}
	target := filepath.FromSlash(d.Path)
	tmp := filepath.Join(filepath.Dir(target), ".noodle-save-"+rand.Text())
	f, err := root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return Document{}, err
	}
	defer root.Remove(tmp)
	if _, err = f.WriteString(d.Content); err == nil {
		err = f.Chmod(mode)
	}
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return Document{}, err
	}
	if closeErr != nil {
		return Document{}, closeErr
	}
	latest, _, err := p.document(ctx, root, d.Path)
	if err != nil || latest.Version != current.Version {
		return Document{}, ErrConflict
	}
	if err = root.Rename(tmp, target); err != nil {
		return Document{}, err
	}
	d.Version = version([]byte(d.Path), []byte(mode.String()), []byte(d.Content))
	return d, nil
}
