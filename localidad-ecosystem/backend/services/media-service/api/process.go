package api

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/draw"
	"image/jpeg"
	"image/png"
	"strings"

	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"

	"localidad/backend/shared/httpx"
)

type processed struct {
	extension     string
	main, small   []byte
	width, height *int
}

const maxPixels = 80_000_000

// process revisa el contenido, no lo que declara el navegador, y vuelve a crear
// las imágenes. Así pesan poco y pierden los datos ocultos del celular, como la
// ubicación donde se tomó la foto.
func process(kind string, raw []byte) (processed, error) {
	if kind == "model" {
		return processed{extension: "glb", main: raw}, checkGLB(raw)
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return processed{}, httpx.Invalid("Sube una imagen JPG, PNG o WebP.")
	}
	if cfg.Width < 200 || cfg.Height < 200 || cfg.Width*cfg.Height > maxPixels {
		return processed{}, httpx.Invalid("La imagen es demasiado pequeña o demasiado grande.")
	}
	if ratio := float64(cfg.Width) / float64(cfg.Height); kind == "panorama" && (ratio < 1.95 || ratio > 2.05) {
		return processed{}, httpx.Invalid("Una foto de 360 grados mide el doble de ancho que de alto. Revisa que sea la foto completa.")
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return processed{}, httpx.Invalid("La imagen está dañada. Prueba con otra.")
	}
	turn := 1
	if format == "jpeg" {
		turn = orientation(raw)
	}
	large, small := 1600, 640
	if kind == "panorama" {
		large, small = 4096, 1024 // lo que aguantan los celulares sencillos
	}
	main := rotate(fit(img, large), turn)
	out := processed{extension: "jpg"}
	if !opaque(main) {
		out.extension = "png"
	}
	w, h := main.Bounds().Dx(), main.Bounds().Dy()
	out.width, out.height = &w, &h
	if out.main, err = encode(main, out.extension, 82); err != nil {
		return out, err
	}
	out.small, err = encode(fit(main, small), out.extension, 78)
	return out, err
}

// phoneWidth es el ancho de la pantalla de casi cualquier celular, en píxeles reales.
const phoneWidth = 1080

// phoneSize achica una foto ya procesada. Si no es más ancha, queda como está.
func phoneSize(raw []byte, extension string) ([]byte, error) {
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	w, h := img.Bounds().Dx(), img.Bounds().Dy()
	if w <= phoneWidth {
		return raw, nil
	}
	return encode(scale(img, phoneWidth, max(h*phoneWidth/w, 1)), extension, 76)
}

func fit(src image.Image, side int) *image.NRGBA {
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	if longest := max(w, h); longest > side {
		w, h = max(w*side/longest, 1), max(h*side/longest, 1)
	}
	return scale(src, w, h)
}

func scale(src image.Image, w, h int) *image.NRGBA {
	b := src.Bounds()
	dst := image.NewNRGBA(image.Rect(0, 0, w, h))
	if w == b.Dx() && h == b.Dy() {
		draw.Draw(dst, dst.Bounds(), src, b.Min, draw.Src)
	} else {
		xdraw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Src, nil)
	}
	return dst
}

func opaque(img *image.NRGBA) bool { return img.Opaque() }

func encode(img image.Image, extension string, quality int) ([]byte, error) {
	var buf bytes.Buffer
	var err error
	if extension == "png" {
		err = png.Encode(&buf, img)
	} else {
		err = jpeg.Encode(&buf, img, &jpeg.Options{Quality: quality})
	}
	return buf.Bytes(), err
}

// rotate endereza la foto según el valor EXIF: el celular guarda la imagen
// acostada y anota cómo girarla.
func rotate(src *image.NRGBA, turn int) *image.NRGBA {
	if turn < 2 || turn > 8 {
		return src
	}
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	dw, dh := w, h
	if turn >= 5 {
		dw, dh = h, w
	}
	dst := image.NewNRGBA(image.Rect(0, 0, dw, dh))
	for y := range h {
		for x := range w {
			var dx, dy int
			switch turn {
			case 2:
				dx, dy = w-1-x, y
			case 3:
				dx, dy = w-1-x, h-1-y
			case 4:
				dx, dy = x, h-1-y
			case 5:
				dx, dy = y, x
			case 6:
				dx, dy = h-1-y, x
			case 7:
				dx, dy = h-1-y, w-1-x
			case 8:
				dx, dy = y, w-1-x
			}
			copy(dst.Pix[dst.PixOffset(dx, dy):][:4], src.Pix[src.PixOffset(x, y):][:4])
		}
	}
	return dst
}

// orientation lee el valor EXIF de un JPEG. Devuelve 1, sin giro, si no lo trae.
func orientation(raw []byte) int {
	for p := 2; p+4 <= len(raw) && raw[p] == 0xFF && raw[p+1] != 0xDA; {
		size := int(binary.BigEndian.Uint16(raw[p+2:]))
		end := p + 2 + size
		if size < 2 || end > len(raw) {
			return 1
		}
		if raw[p+1] == 0xE1 && bytes.HasPrefix(raw[p+4:end], []byte("Exif\x00\x00")) {
			return tiffOrientation(raw[p+10 : end])
		}
		p = end
	}
	return 1
}

func tiffOrientation(t []byte) int {
	if len(t) < 8 {
		return 1
	}
	var order binary.ByteOrder = binary.BigEndian
	if t[0] == 'I' {
		order = binary.LittleEndian
	}
	ifd := int64(order.Uint32(t[4:]))
	if ifd+2 > int64(len(t)) {
		return 1
	}
	count := int64(order.Uint16(t[ifd:]))
	for i := range count {
		e := ifd + 2 + i*12
		if e+12 > int64(len(t)) {
			return 1
		}
		if order.Uint16(t[e:]) == 0x0112 {
			return int(order.Uint16(t[e+8:]))
		}
	}
	return 1
}

// checkGLB acepta solo un modelo completo en un archivo: sin direcciones
// externas que el celular del cliente tendría que visitar.
func checkGLB(raw []byte) error {
	invalid := httpx.Invalid("Sube un modelo 3D en formato .glb, versión 2.")
	if len(raw) < 20 || string(raw[:4]) != "glTF" || binary.LittleEndian.Uint32(raw[4:]) != 2 ||
		int(binary.LittleEndian.Uint32(raw[8:])) != len(raw) || string(raw[16:20]) != "JSON" {
		return invalid
	}
	size := int64(binary.LittleEndian.Uint32(raw[12:]))
	if 20+size > int64(len(raw)) {
		return invalid
	}
	type ref struct {
		URI string `json:"uri"`
	}
	var doc struct {
		Buffers []ref `json:"buffers"`
		Images  []ref `json:"images"`
	}
	if json.Unmarshal(raw[20:20+size], &doc) != nil {
		return invalid
	}
	for _, r := range append(doc.Buffers, doc.Images...) {
		if r.URI != "" && !strings.HasPrefix(r.URI, "data:") {
			return httpx.Invalid("El modelo 3D usa archivos externos. Expórtalo en un solo archivo .glb.")
		}
	}
	return nil
}
