package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

const markerPattern = `^\[SEAGULL-BOT-AUTH v1 project=proj-1 bot=B0005 ts=\d+ sig=[0-9a-f]{64}\]$`

func writeProjectFile(t *testing.T, dir, content string) {
	t.Helper()
	seagullDir := filepath.Join(dir, ".seagull")
	if err := os.MkdirAll(seagullDir, 0o755); err != nil {
		t.Fatalf("mkdir .seagull: %v", err)
	}
	if err := os.WriteFile(filepath.Join(seagullDir, "project.json"), []byte(content), 0o600); err != nil {
		t.Fatalf("write project.json: %v", err)
	}
}

func withWorkingDir(t *testing.T, dir string) {
	t.Helper()
	previous, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir %s: %v", dir, err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(previous)
	})
}

func TestBuildMarkerFormatAndSignature(t *testing.T) {
	project := projectFile{
		SchemaVersion: 1,
		ProjectID:     "proj-1",
		BotAuthKey:    "sk-proj-secret",
	}
	marker, err := buildMarker(project, "B0005", time.UnixMilli(1700000000123))
	if err != nil {
		t.Fatalf("buildMarker: %v", err)
	}
	want := "[SEAGULL-BOT-AUTH v1 project=proj-1 bot=B0005 ts=1700000000123 sig=6e5db80f248b245b1ef3341734ce554c34de6b110e444c9ad5aedad75893fda9]"
	if marker != want {
		t.Fatalf("marker mismatch:\n got: %s\nwant: %s", marker, want)
	}
}

func TestBuildMarkerRejectsInvalidInputs(t *testing.T) {
	valid := projectFile{SchemaVersion: 1, ProjectID: "proj-1", BotAuthKey: "sk-proj-secret"}

	if _, err := buildMarker(valid, "B 0005", time.Now()); err == nil {
		t.Fatal("expected invalid bot number to fail")
	}
	emptyKey := valid
	emptyKey.BotAuthKey = ""
	if _, err := buildMarker(emptyKey, "B0005", time.Now()); err == nil {
		t.Fatal("expected missing key to fail")
	}
	badProject := valid
	badProject.ProjectID = "proj 1]"
	if _, err := buildMarker(badProject, "B0005", time.Now()); err == nil {
		t.Fatal("expected invalid project id to fail")
	}
}

func TestRunsFromNestedDirectoryAndPrintsOnlyMarker(t *testing.T) {
	root := t.TempDir()
	const key = "sk-proj-super-secret"
	writeProjectFile(t, root, `{"schemaVersion":1,"projectId":"proj-1","name":"demo","seagullBaseUrl":"http://localhost:3100","botAuthKey":"`+key+`"}`)
	nested := filepath.Join(root, "a", "b")
	if err := os.MkdirAll(nested, 0o755); err != nil {
		t.Fatalf("mkdir nested: %v", err)
	}
	withWorkingDir(t, nested)

	var stdout, stderr bytes.Buffer
	code := run([]string{"--bot", "B0005"}, &stdout, &stderr)
	if code != 0 {
		t.Fatalf("exit code = %d, stderr = %s", code, stderr.String())
	}
	if stderr.Len() != 0 {
		t.Fatalf("expected empty stderr, got %q", stderr.String())
	}
	lines := strings.Split(strings.TrimSuffix(stdout.String(), "\n"), "\n")
	if len(lines) != 1 {
		t.Fatalf("expected exactly one stdout line, got %q", stdout.String())
	}
	if !regexp.MustCompile(markerPattern).MatchString(lines[0]) {
		t.Fatalf("unexpected marker: %q", lines[0])
	}
	if strings.Contains(stdout.String(), key) {
		t.Fatal("stdout must never contain the project key")
	}
}

func TestGlobalBotFallbackWithoutProjectFile(t *testing.T) {
	root := t.TempDir()
	withWorkingDir(t, root)

	var stdout, stderr bytes.Buffer
	code := run([]string{"--bot", "B0005"}, &stdout, &stderr)
	if code != 0 {
		t.Fatalf("exit code = %d, stderr = %s", code, stderr.String())
	}
	if stderr.Len() != 0 {
		t.Fatalf("expected empty stderr, got %q", stderr.String())
	}
	lines := strings.Split(strings.TrimSuffix(stdout.String(), "\n"), "\n")
	if len(lines) != 1 {
		t.Fatalf("expected exactly one stdout line, got %q", stdout.String())
	}
	globalPattern := `^\[SEAGULL-BOT-AUTH v1 project= bot=B0005 ts=\d+ sig=[0-9a-f]{64}\]$`
	if !regexp.MustCompile(globalPattern).MatchString(lines[0]) {
		t.Fatalf("unexpected global marker: %q", lines[0])
	}
	if strings.Contains(stdout.String(), "sk-proj-") {
		t.Fatal("stdout must never contain the default key")
	}
}

func TestGlobalBotMarkerSignatureUsesDefaultKey(t *testing.T) {
	project := projectFile{SchemaVersion: supportedSchemaVersion, ProjectID: "", BotAuthKey: defaultGlobalBotAuthKey}
	const ts = int64(1700000000123)
	marker, err := buildMarker(project, "B0005", time.UnixMilli(ts))
	if err != nil {
		t.Fatalf("buildMarker: %v", err)
	}
	mac := hmac.New(sha256.New, []byte(defaultGlobalBotAuthKey))
	_, _ = mac.Write([]byte("|B0005|1700000000123"))
	want := hex.EncodeToString(mac.Sum(nil))
	wantMarker := "[SEAGULL-BOT-AUTH v1 project= bot=B0005 ts=1700000000123 sig=" + want + "]"
	if marker != wantMarker {
		t.Fatalf("marker mismatch:\n got: %s\nwant: %s", marker, wantMarker)
	}
}

func TestDoesNotLeakKeyOnInvalidProjectFile(t *testing.T) {
	root := t.TempDir()
	const key = "sk-proj-must-not-leak"
	writeProjectFile(t, root, `{"schemaVersion":1,"projectId":"proj-1","botAuthKey":"`+key+`"`)
	withWorkingDir(t, root)

	var stdout, stderr bytes.Buffer
	code := run([]string{"--bot", "B0005"}, &stdout, &stderr)
	if code == 0 {
		t.Fatal("expected non-zero exit for malformed project.json")
	}
	if strings.Contains(stderr.String()+stdout.String(), key) {
		t.Fatal("output must never contain the project key")
	}
}

func TestMissingKeyFailsWithActionableMessage(t *testing.T) {
	root := t.TempDir()
	writeProjectFile(t, root, `{"schemaVersion":1,"projectId":"proj-1"}`)
	withWorkingDir(t, root)

	var stdout, stderr bytes.Buffer
	code := run([]string{"--bot", "B0005"}, &stdout, &stderr)
	if code == 0 {
		t.Fatal("expected non-zero exit when botAuthKey is missing")
	}
	if !strings.Contains(stderr.String(), "botAuthKey") {
		t.Fatalf("expected an actionable error, got %q", stderr.String())
	}
}

func TestRejectsMissingOrInvalidBot(t *testing.T) {
	root := t.TempDir()
	writeProjectFile(t, root, `{"schemaVersion":1,"projectId":"proj-1","botAuthKey":"sk-proj-secret"}`)
	withWorkingDir(t, root)

	for _, args := range [][]string{{}, {"--bot", "B 0005"}, {"--bot", ""}} {
		var stdout, stderr bytes.Buffer
		if code := run(args, &stdout, &stderr); code == 0 {
			t.Fatalf("args %v: expected non-zero exit", args)
		}
	}
}

func TestFindProjectFileWalksUp(t *testing.T) {
	root := t.TempDir()
	writeProjectFile(t, root, `{"schemaVersion":1}`)
	nested := filepath.Join(root, "x", "y")
	if err := os.MkdirAll(nested, 0o755); err != nil {
		t.Fatalf("mkdir nested: %v", err)
	}
	found, err := findProjectFile(nested)
	if err != nil {
		t.Fatalf("findProjectFile: %v", err)
	}
	want := filepath.Join(root, ".seagull", "project.json")
	if found != want {
		t.Fatalf("found = %s, want %s", found, want)
	}
}

func TestVersionFlag(t *testing.T) {
	var stdout, stderr bytes.Buffer
	if code := run([]string{"--version"}, &stdout, &stderr); code != 0 {
		t.Fatalf("exit code = %d, stderr = %s", code, stderr.String())
	}
	if !strings.HasPrefix(stdout.String(), binaryName+" ") {
		t.Fatalf("unexpected version output: %q", stdout.String())
	}
}
