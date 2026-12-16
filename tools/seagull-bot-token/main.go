// Command seagull-bot-token prints a project-scoped bot auth marker for the
// current project directory.
//
// The tool walks up from the current working directory to find
// .seagull/project.json (written by Rock when a project is enabled), signs
// "<projectId>|<botNo>|<epochMs>" with the project botAuthKey using
// HMAC-SHA256, and writes exactly one marker line to stdout:
//
//	[SEAGULL-BOT-AUTH v1 project=<projectId> bot=<no> ts=<epochMs> sig=<hex>]
//
// The project key is never printed, including on errors.
package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const (
	binaryName             = "seagull-bot-token"
	tokenVersion           = "v1"
	supportedSchemaVersion = 1
	projectDirName         = ".seagull"
	projectFileName        = "project.json"
)

// version is overridden at build time with:
//
//	-ldflags "-X main.version=<version>"
var version = "dev"

var (
	botNoPattern     = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)
	projectIDPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$`)
)

// projectFile is the subset of .seagull/project.json needed to sign a token.
type projectFile struct {
	SchemaVersion  int    `json:"schemaVersion"`
	ProjectID      string `json:"projectId"`
	Slug           string `json:"slug,omitempty"`
	Name           string `json:"name,omitempty"`
	SeagullBaseURL string `json:"seagullBaseUrl,omitempty"`
	BotAuthKey     string `json:"botAuthKey"`
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet(binaryName, flag.ContinueOnError)
	fs.SetOutput(stderr)
	bot := fs.String("bot", "", "bot number, e.g. B0005 (required)")
	showVersion := fs.Bool("version", false, "print the tool version and exit")
	fs.Usage = func() {
		fmt.Fprintf(stderr, "usage: %s --bot <no>\n", binaryName)
		fs.PrintDefaults()
	}
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if *showVersion {
		fmt.Fprintf(stdout, "%s %s\n", binaryName, version)
		return 0
	}
	if fs.NArg() > 0 {
		fmt.Fprintf(stderr, "%s: unexpected positional arguments\n", binaryName)
		return 2
	}

	botNo := strings.TrimSpace(*bot)
	if botNo == "" {
		fmt.Fprintf(stderr, "%s: --bot <no> is required (e.g. --bot B0005)\n", binaryName)
		return 2
	}
	if !botNoPattern.MatchString(botNo) {
		fmt.Fprintf(stderr, "%s: invalid bot number (allowed: letters, digits, '.', '_', '-'; max 64 chars)\n", binaryName)
		return 2
	}

	cwd, err := os.Getwd()
	if err != nil {
		fmt.Fprintf(stderr, "%s: cannot determine the current directory\n", binaryName)
		return 1
	}
	path, err := findProjectFile(cwd)
	if err != nil {
		fmt.Fprintf(stderr, "%s: %s\n", binaryName, err)
		return 1
	}
	project, err := loadProjectFile(path)
	if err != nil {
		fmt.Fprintf(stderr, "%s: %s\n", binaryName, err)
		return 1
	}
	marker, err := buildMarker(project, botNo, time.Now())
	if err != nil {
		fmt.Fprintf(stderr, "%s: %s\n", binaryName, err)
		return 1
	}
	fmt.Fprintln(stdout, marker)
	return 0
}

// findProjectFile walks up from startDir looking for .seagull/project.json.
func findProjectFile(startDir string) (string, error) {
	dir, err := filepath.Abs(startDir)
	if err != nil {
		return "", errors.New("cannot resolve the starting directory")
	}
	for {
		candidate := filepath.Join(dir, projectDirName, projectFileName)
		info, statErr := os.Stat(candidate)
		if statErr == nil && !info.IsDir() {
			return candidate, nil
		}
		if statErr != nil && !errors.Is(statErr, os.ErrNotExist) {
			return "", fmt.Errorf("cannot inspect %s/.seagull/project.json", dir)
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", errors.New("no .seagull/project.json found in the current directory or any parent; run inside a project enabled in Rock")
		}
		dir = parent
	}
}

// loadProjectFile reads and validates the project secret file without ever
// echoing its contents.
func loadProjectFile(path string) (projectFile, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return projectFile{}, errors.New("cannot read .seagull/project.json")
	}
	var project projectFile
	decoder := json.NewDecoder(bytes.NewReader(data))
	if err := decoder.Decode(&project); err != nil {
		return projectFile{}, errors.New("invalid .seagull/project.json: not valid JSON")
	}
	if project.SchemaVersion != supportedSchemaVersion {
		return projectFile{}, fmt.Errorf("unsupported .seagull/project.json schemaVersion %d (expected %d)", project.SchemaVersion, supportedSchemaVersion)
	}
	project.ProjectID = strings.TrimSpace(project.ProjectID)
	project.BotAuthKey = strings.TrimSpace(project.BotAuthKey)
	if project.ProjectID == "" {
		return projectFile{}, errors.New(".seagull/project.json is missing projectId")
	}
	if !projectIDPattern.MatchString(project.ProjectID) {
		return projectFile{}, errors.New(".seagull/project.json has an invalid projectId")
	}
	if project.BotAuthKey == "" {
		return projectFile{}, errors.New(".seagull/project.json is missing botAuthKey; enable the project in Rock again")
	}
	return project, nil
}

// buildMarker returns the [SEAGULL-BOT-AUTH v1 ...] marker line.
func buildMarker(project projectFile, botNo string, now time.Time) (string, error) {
	if !projectIDPattern.MatchString(project.ProjectID) {
		return "", errors.New("invalid projectId")
	}
	if !botNoPattern.MatchString(botNo) {
		return "", errors.New("invalid bot number")
	}
	if project.BotAuthKey == "" {
		return "", errors.New("missing botAuthKey; enable the project in Rock again")
	}
	ts := now.UnixMilli()
	payload := fmt.Sprintf("%s|%s|%d", project.ProjectID, botNo, ts)
	mac := hmac.New(sha256.New, []byte(project.BotAuthKey))
	_, _ = mac.Write([]byte(payload))
	sig := hex.EncodeToString(mac.Sum(nil))
	return fmt.Sprintf("[SEAGULL-BOT-AUTH %s project=%s bot=%s ts=%d sig=%s]", tokenVersion, project.ProjectID, botNo, ts, sig), nil
}
