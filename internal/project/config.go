package project

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/poteto/noodle/config"
)

const configFile = ".noodle.toml"

// ConfigDocument keeps the exact file text so editing settings does not discard
// comments or sections that the UI does not understand.
type ConfigDocument struct {
	Content string `json:"content"`
	Version string `json:"version"`
}

var ErrInvalidConfig = errors.New("invalid configuration")

// Settings reports field names only. Parser errors can contain scripts and secrets.
func (d ConfigDocument) Settings() (config.Config, []string, error) {
	cfg, validation, err := config.ParseWithDiagnostics([]byte(d.Content))
	if err != nil {
		return config.Config{}, nil, fmt.Errorf("%w: cannot parse .noodle.toml", ErrInvalidConfig)
	}
	problems := []string{}
	for _, diagnostic := range validation.Diagnostics {
		if diagnostic.Severity == config.DiagnosticSeverityFatal || diagnostic.Code == config.DiagnosticCodeConfigValueNormalized {
			problems = append(problems, diagnostic.FieldPath)
		}
	}
	return cfg, problems, nil
}

func (p *Project) configDocument(root *os.Root) (ConfigDocument, os.FileMode, error) {
	b, mode, err := file(root, configFile)
	if errors.Is(err, os.ErrNotExist) {
		return ConfigDocument{Content: "", Version: version([]byte(configFile))}, 0o600, nil
	}
	if err != nil {
		return ConfigDocument{}, 0, err
	}
	return ConfigDocument{Content: string(b), Version: version([]byte(configFile), b)}, mode, nil
}

func (p *Project) ReadConfig(ctx context.Context) (ConfigDocument, error) {
	if err := p.checkout(ctx); err != nil {
		return ConfigDocument{}, err
	}
	root, err := p.root()
	if err != nil {
		return ConfigDocument{}, err
	}
	defer root.Close()
	d, _, err := p.configDocument(root)
	return d, err
}

func (p *Project) SaveConfig(ctx context.Context, d ConfigDocument) (ConfigDocument, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(d.Content) > limit {
		return ConfigDocument{}, ErrLarge
	}
	_, problems, err := d.Settings()
	if err != nil {
		return ConfigDocument{}, err
	}
	if len(problems) > 0 {
		return ConfigDocument{}, fmt.Errorf("%w: %s", ErrInvalidConfig, strings.Join(problems, ", "))
	}
	if err := p.checkout(ctx); err != nil {
		return ConfigDocument{}, err
	}
	root, err := p.root()
	if err != nil {
		return ConfigDocument{}, err
	}
	defer root.Close()
	current, mode, err := p.configDocument(root)
	if err != nil {
		return ConfigDocument{}, err
	}
	if current.Version != d.Version {
		return ConfigDocument{}, ErrConflict
	}
	if mode&0200 == 0 {
		return ConfigDocument{}, ErrRestricted
	}
	tmp := ".noodle-save-" + rand.Text()
	f, err := root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return ConfigDocument{}, err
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
		return ConfigDocument{}, err
	}
	if closeErr != nil {
		return ConfigDocument{}, closeErr
	}
	latest, lastMode, err := p.configDocument(root)
	if err != nil || latest.Version != current.Version || lastMode != mode {
		return ConfigDocument{}, ErrConflict
	}
	if err := root.Rename(tmp, filepath.FromSlash(configFile)); err != nil {
		return ConfigDocument{}, err
	}
	d.Version = version([]byte(configFile), []byte(d.Content))
	return d, nil
}
