package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode"
)

var addr = "127.0.0.1:8787"

func words(s string) []string {
	return strings.FieldsFunc(strings.ReplaceAll(strings.ReplaceAll(strings.ToLower(s), "'", ""), "’", ""), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}
func edits(a, b []string) int {
	d := make([]int, len(b)+1)
	for j := range d {
		d[j] = j
	}
	for i, x := range a {
		prev := d[0]
		d[0] = i + 1
		for j, y := range b {
			cost := 1
			if x == y {
				cost = 0
			}
			prev, d[j+1] = d[j+1], min(d[j]+1, d[j+1]+1, prev+cost)
		}
	}
	return d[len(b)]
}
func readableAssets(names ...string) bool {
	for _, name := range names {
		f, err := os.Open("web/assets/" + name)
		if err != nil {
			return false
		}
		info, err := f.Stat()
		f.Close()
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			return false
		}
	}
	return true
}

func handler() http.Handler {
	mux := http.NewServeMux()
	files := http.FileServer(http.Dir("web"))
	for _, path := range []string{
		"/{$}", "/index.html", "/style.css", "/app.mjs", "/comparison.mjs", "/continuity.mjs",
		"/render.mjs", "/replay.mjs", "/review.mjs", "/seek.mjs", "/speech.mjs", "/statements.mjs", "/worker.mjs",
		"/assets/vision_bundle.mjs", "/assets/face.task", "/assets/blaze.tflite", "/assets/tokens.json",
		"/assets/ort.wasm.min.mjs", "/assets/ort-wasm-simd-threaded.mjs", "/assets/ort-wasm-simd-threaded.wasm",
		"/assets/lipread_ctc.int8.onnx", "/assets/wasm/vision_wasm_internal.js", "/assets/wasm/vision_wasm_internal.wasm",
		"/assets/wasm/vision_wasm_nosimd_internal.js", "/assets/wasm/vision_wasm_nosimd_internal.wasm",
	} {
		mux.Handle("GET "+path, files)
	}
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		motion := readableAssets("vision_bundle.mjs", "face.task", "wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm", "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm")
		ready := motion && readableAssets("blaze.tflite", "tokens.json", "ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm", "lipread_ctc.int8.onnx")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"motion": motion, "research": ready})
	})
	mux.HandleFunc("POST /api/score", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Reference, Hypothesis string }
		if r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&in) != nil {
			http.Error(w, "invalid JSON", 400)
			return
		}
		a, b := words(in.Reference), words(in.Hypothesis)
		if len(a) == 0 || len(a) > 500 || len(b) > 500 {
			http.Error(w, "Enter 1–500 reference words", 400)
			return
		}
		n := edits(a, b)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"errors": n, "words": len(a), "wer": float64(n) / float64(len(a))})
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+addr) {
			http.Error(w, "local only", 403)
			return
		}
		w.Header().Set("Content-Security-Policy", "default-src 'self'; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
		w.Header().Set("Cache-Control", "no-store")
		mux.ServeHTTP(w, r)
	})
}
func main() {
	bench := flag.Bool("bench", false, "serve on a private ephemeral loopback port")
	container := flag.Bool("container", false, "listen on container interfaces behind a loopback-only published port")
	flag.Parse()
	bind := addr
	if *container {
		bind = "0.0.0.0:8787"
	}
	if *bench {
		bind = "127.0.0.1:0"
	}
	listener, err := net.Listen("tcp", bind)
	if err != nil {
		log.Fatal(err)
	}
	if *bench {
		addr = listener.Addr().String()
		fmt.Println("http://" + addr)
	} else {
		log.Print("Open http://" + addr)
	}
	s := http.Server{Handler: handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second}
	log.Fatal(s.Serve(listener))
}
