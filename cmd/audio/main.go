// Command audio reads one clip from stdin. Only the final sidecar goes to stdout.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const model = "/models/ggml-tiny.en.bin"
const digest = "921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f"

type segment struct {
	Offsets struct {
		From int `json:"from"`
		To   int `json:"to"`
	} `json:"offsets"`
	Text string `json:"text"`
}
type captions struct {
	Clip     string    `json:"clipSHA256"`
	Model    string    `json:"model"`
	Segments []segment `json:"transcription"`
}

func copyHash(dst io.Writer, src io.Reader, limit int64) (string, error) {
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), io.LimitReader(src, limit+1))
	if err != nil || n == 0 || n > limit {
		return "", errors.New("empty, oversized or unreadable input")
	}
	return fmt.Sprintf("%x", h.Sum(nil)), nil
}

func run() error {
	dir, err := os.MkdirTemp("", "veritas-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	input, err := os.Create(filepath.Join(dir, "clip"))
	if err != nil {
		return err
	}
	id, err := copyHash(input, os.Stdin, 100<<20)
	if closeErr := input.Close(); err != nil || closeErr != nil {
		return errors.New("expected a clip of at most 100 MiB on stdin")
	}
	weights, err := os.Open(model)
	if err != nil {
		return errors.New("run the audio-assets installer first")
	}
	hash, err := copyHash(io.Discard, weights, 80<<20)
	weights.Close()
	if err != nil || hash != digest {
		return errors.New("audio model verification failed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	wav := filepath.Join(dir, "audio.wav")
	// Only accept local, self-contained media. Limit decoded work independently of the file size.
	if err := exec.CommandContext(ctx, "ffmpeg", "-nostdin", "-v", "error",
		"-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
		"-threads", "1", "-i", input.Name(), "-map", "0:a:0", "-t", "12.1",
		"-ac", "1", "-ar", "16000", "-bitexact", "-c:a", "pcm_s16le", wav).Run(); err != nil {
		return errors.New("no decodable audio in MP4 or WebM")
	}
	// The bitexact muxer writes a canonical PCM header without metadata.
	audio, err := os.ReadFile(wav)
	if err != nil || len(audio) < 3244 || len(audio) > 12*32000+2048 || string(audio[36:40]) != "data" {
		return errors.New("expected audio from a short clip (up to 12 seconds)")
	}
	if silentOrTone(audio[44:]) {
		return errors.New("silence or steady tone detected")
	}
	out := filepath.Join(dir, "words")
	if err := exec.CommandContext(ctx, "whisper-cli", "-ng", "-t", "2", "-l", "en", "-m", model, "-f", wav, "-oj", "-of", out).Run(); err != nil {
		return errors.New("audio inference failed or timed out")
	}
	raw, err := os.ReadFile(out + ".json")
	if err != nil {
		return errors.New("missing audio output")
	}
	return writeCaptions(os.Stdout, raw, id)
}

// A single sinusoid satisfies x[i-1]+x[i+1] = 2*cos(w)*x[i].
// Reject only an almost exact fit across the entire clip. This is not a VAD.
func silentOrTone(pcm []byte) bool {
	var previous, current, power, cross, neighbors float64
	for i := 0; i+1 < len(pcm); i += 2 {
		next := float64(int16(binary.LittleEndian.Uint16(pcm[i:])))
		if i >= 4 {
			sum := previous + next
			power += current * current
			cross += current * sum
			neighbors += sum * sum
		}
		previous, current = current, next
	}
	return power == 0 || neighbors-cross*cross/power < 0.002*0.002*power
}

func writeCaptions(w io.Writer, raw []byte, id string) error {
	var result struct {
		Segments []segment `json:"transcription"`
	}
	if json.Unmarshal(raw, &result) != nil || len(result.Segments) == 0 {
		return errors.New("no audio prediction")
	}
	c := captions{Clip: id, Model: "whisper.cpp tiny.en", Segments: result.Segments}
	end := 0
	for i, s := range c.Segments {
		c.Segments[i].Text = strings.TrimSpace(s.Text)
		if c.Segments[i].Text == "" || s.Offsets.From < end || s.Offsets.To <= s.Offsets.From || s.Offsets.To > 12000 {
			return errors.New("unusable audio segment")
		}
		end = s.Offsets.To
	}
	return json.NewEncoder(w).Encode(c)
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
