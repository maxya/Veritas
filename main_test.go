package main

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestDistance(t *testing.T) {
	for _, c := range []struct {
		a, b string
		n    int
	}{{"We’re HERE!", "we're here", 0}, {"one two", "three", 2}, {"", "insert", 1}, {"a b c", "a b", 1}} {
		if edits(words(c.a), words(c.b)) != c.n {
			t.Fatal(c)
		}
	}
}
func TestAPI(t *testing.T) {
	for _, x := range []struct {
		origin, body string
		want         int
	}{{"https://x.test", "{}", 403}, {"", "{}", 400}, {"", `{"reference":"hi","hypothesis":"hi"}`, 200}} {
		r := httptest.NewRequest("POST", "http://"+addr+"/api/score", strings.NewReader(x.body))
		r.Header.Set("Origin", x.origin)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler().ServeHTTP(w, r)
		if w.Code != x.want {
			t.Fatal(w.Code)
		}
	}
}

func TestControlScoreAndWorkerPolicy(t *testing.T) {
	for _, tc := range []struct{ path, method, body, contains string }{
		{"/api/score", "POST", `{"reference":"one two three","hypothesis":""}`, `"errors":3`},
		{"/worker.mjs", "GET", "", "InferenceSession"},
	} {
		r := httptest.NewRequest(tc.method, "http://"+addr+tc.path, strings.NewReader(tc.body))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler().ServeHTTP(w, r)
		if w.Code != 200 || !strings.Contains(w.Body.String(), tc.contains) || !strings.Contains(w.Header().Get("Content-Security-Policy"), "worker-src 'self'") {
			t.Fatal(tc.path, w.Code)
		}
		if tc.path == "/worker.mjs" && !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatal(w.Header())
		}
	}
}

func TestPublishedOrigin(t *testing.T) {
	for _, tc := range []struct {
		host, origin string
		status       int
	}{
		{"127.0.0.1:8787", "http://127.0.0.1:8787", 200},
		{"0.0.0.0:8787", "", 403},
		{"app:8787", "", 403},
		{"127.0.0.1:8787", "http://app:8787", 403},
	} {
		req := httptest.NewRequest("GET", "http://"+tc.host+"/api/status", nil)
		req.Header.Set("Origin", tc.origin)
		res := httptest.NewRecorder()
		handler().ServeHTTP(res, req)
		if res.Code != tc.status {
			t.Fatalf("%s %s: %d", tc.host, tc.origin, res.Code)
		}
	}
}

func TestMissingAssets(t *testing.T) {
	dir := t.TempDir()
	old, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Chdir(dir); err != nil {
		t.Fatal(err)
	}
	defer os.Chdir(old)
	if err = os.MkdirAll("web/assets", 0755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("web/assets/face.task", nil, 0600); err != nil {
		t.Fatal(err)
	}
	if readableAssets("face.task") || readableAssets("missing") || readableAssets(".") {
		t.Fatal("accepted unusable assets")
	}
	res := httptest.NewRecorder()
	handler().ServeHTTP(res, httptest.NewRequest("GET", "http://"+addr+"/api/status", nil))
	if !strings.Contains(res.Body.String(), `"motion":false`) {
		t.Fatal(res.Body)
	}
}

func TestRuntimeFilesOnly(t *testing.T) {
	h := handler()
	entries, err := os.ReadDir("web")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".mjs") && entry.Name() != "style.css" {
			continue
		}
		r := httptest.NewRecorder()
		h.ServeHTTP(r, httptest.NewRequest("GET", "http://"+addr+"/"+entry.Name(), nil))
		if r.Code != 200 {
			t.Errorf("runtime file %s: %d", entry.Name(), r.Code)
		}
	}
	dir := t.TempDir()
	old, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Chdir(dir); err != nil {
		t.Fatal(err)
	}
	defer os.Chdir(old)
	if err = os.MkdirAll("web/assets", 0755); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/review.json", "/assets/.verified", "/assets/clip.webm", "/assets/"} {
		if !strings.HasSuffix(path, "/") {
			if err = os.WriteFile("web"+path, []byte("private"), 0600); err != nil {
				t.Fatal(err)
			}
		}
		r := httptest.NewRecorder()
		h.ServeHTTP(r, httptest.NewRequest("GET", "http://"+addr+path, nil))
		if r.Code != 404 {
			t.Errorf("%s: %d", path, r.Code)
		}
	}
}
