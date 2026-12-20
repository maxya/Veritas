package main

import (
	"bytes"
	"encoding/binary"
	"math"
	"strings"
	"testing"
)

func TestCopyHash(t *testing.T) {
	for _, s := range []string{"", "abc", "abcd"} {
		var out bytes.Buffer
		hash, err := copyHash(&out, strings.NewReader(s), 3)
		if s == "abc" {
			if err != nil || out.String() != s || hash != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
				t.Fatal("bad clip digest")
			}
		} else if err == nil {
			t.Fatal("invalid clip accepted")
		}
	}
}

func TestCaptionConversion(t *testing.T) {
	var out bytes.Buffer
	raw := `{"model":{"type":"tiny"},"params":{"file":"private"},"transcription":[{"offsets":{"from":0,"to":1000},"text":" hello"}]}`
	if err := writeCaptions(&out, []byte(raw), "hash"); err != nil || strings.Contains(out.String(), "private") || !strings.Contains(out.String(), `"text":"hello"`) {
		t.Fatal(err, out.String())
	}
	for _, bad := range []string{"{}", strings.Replace(raw, "1000", "13000", 1), strings.Replace(raw, "hello", "", 1)} {
		out.Reset()
		if writeCaptions(&out, []byte(bad), "hash") == nil || out.Len() != 0 {
			t.Fatal("accepted malformed captions")
		}
	}
}

func TestNonSpeech(t *testing.T) {
	pcm := make([]byte, 32000)
	if !silentOrTone(pcm) {
		t.Fatal("accepted silence")
	}
	for _, f := range []float64{440, 500, 1000} {
		for i := 0; i < 16000; i++ {
			binary.LittleEndian.PutUint16(pcm[2*i:], uint16(int16(4000*math.Sin(2*math.Pi*f*float64(i)/16000))))
		}
		if !silentOrTone(pcm) {
			t.Fatal("accepted tone", f)
		}
	}
	for i := 0; i < 8000; i++ {
		binary.LittleEndian.PutUint16(pcm[2*i:], uint16(int16(4000*math.Sin(2*math.Pi*137*float64(i)/16000))))
	}
	if silentOrTone(pcm) {
		t.Fatal("rejected a changing signal")
	}
}
