package main

import (
	"net/http/httptest"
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
