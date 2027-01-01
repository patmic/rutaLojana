package api

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"testing"
)

// phone crea una foto como la de un celular: mitad izquierda roja, mitad derecha
// azul, con la orientación en EXIF.
func phone(t *testing.T, w, h, turn int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			c := color.NRGBA{220, 20, 20, 255}
			if x >= w/2 {
				c = color.NRGBA{20, 20, 220, 255}
			}
			img.SetNRGBA(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, nil); err != nil {
		t.Fatal(err)
	}
	tiff := []byte("II*\x00\x08\x00\x00\x00\x01\x00\x12\x01\x03\x00\x01\x00\x00\x00")
	tiff = append(tiff, byte(turn), 0, 0, 0, 0, 0, 0, 0)
	body := append([]byte("Exif\x00\x00"), tiff...)
	app1 := append([]byte{0xFF, 0xE1}, binary.BigEndian.AppendUint16(nil, uint16(len(body)+2))...)
	raw := buf.Bytes()
	return append(append(append([]byte{}, raw[:2]...), append(app1, body...)...), raw[2:]...)
}

func TestPhotoIsStraightenedAndCleaned(t *testing.T) {
	out, err := process("photo", phone(t, 2400, 1200, 6)) // girada a la derecha
	if err != nil {
		t.Fatal(err)
	}
	if *out.width != 800 || *out.height != 1600 {
		t.Errorf("debía quedar vertical de 800x1600, obtuve %dx%d", *out.width, *out.height)
	}
	if bytes.Contains(out.main, []byte("Exif")) {
		t.Error("la foto conserva los datos ocultos del celular")
	}
	img, err := jpeg.Decode(bytes.NewReader(out.main))
	if err != nil {
		t.Fatal(err)
	}
	if r, _, b, _ := img.At(400, 100).RGBA(); r < b {
		t.Error("lo que estaba a la izquierda debía quedar arriba")
	}
	if small, _ := jpeg.DecodeConfig(bytes.NewReader(out.small)); small.Height != 640 {
		t.Errorf("la versión pequeña mide %d de alto", small.Height)
	}
}

func TestPanoramaNeedsFullSphere(t *testing.T) {
	if _, err := process("panorama", phone(t, 1200, 800, 1)); err == nil {
		t.Error("una foto normal no es de 360 grados")
	}
	if out, err := process("panorama", phone(t, 1200, 600, 1)); err != nil || *out.width != 1200 {
		t.Errorf("una foto 2:1 debía aceptarse sin agrandarla: %v", err)
	}
}

func glb(doc string) []byte {
	for len(doc)%4 != 0 {
		doc += " "
	}
	le := binary.LittleEndian
	out := le.AppendUint32(le.AppendUint32([]byte("glTF"), 2), uint32(20+len(doc)))
	return append(append(le.AppendUint32(out, uint32(len(doc))), "JSON"...), doc...)
}

func TestModel(t *testing.T) {
	for name, tc := range map[string]struct {
		raw []byte
		ok  bool
	}{
		"completo":        {glb(`{"asset":{"version":"2.0"},"buffers":[{"byteLength":4}]}`), true},
		"archivo externo": {glb(`{"images":[{"uri":"https://otro.test/foto.png"}]}`), false},
		"cortado":         {glb(`{"asset":{}}`)[:24], false},
		"no es un modelo": {[]byte("<script>alert(1)</script>"), false},
	} {
		if _, err := process("model", tc.raw); (err == nil) != tc.ok {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestPhoneSize(t *testing.T) {
	big := phone(t, 1600, 1200, 1)
	out, err := phoneSize(big, "jpg")
	if err != nil {
		t.Fatal(err)
	}
	if c, _ := jpeg.DecodeConfig(bytes.NewReader(out)); c.Width != 1080 || c.Height != 810 || len(out) >= len(big) {
		t.Errorf("la del celular mide %dx%d y pesa %d de %d", c.Width, c.Height, len(out), len(big))
	}
	small := phone(t, 900, 1200, 1)
	if same, err := phoneSize(small, "jpg"); err != nil || !bytes.Equal(same, small) {
		t.Error("una foto angosta no se toca")
	}
}
