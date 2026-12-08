package service

import (
	"bytes"
	"regexp"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

const pelicanSVGNamespace = "http://www.w3.org/2000/svg"

var pelicanSVGElements = map[string]bool{
	"g": true, "defs": true, "path": true, "circle": true, "ellipse": true,
	"rect": true, "line": true, "polygon": true, "polyline": true,
	"linearGradient": true, "radialGradient": true, "stop": true,
	"clipPath": true, "mask": true,
}

var pelicanSVGGeometry = map[string]bool{
	"viewBox": true, "width": true, "height": true,
	"x": true, "y": true, "x1": true, "y1": true, "x2": true, "y2": true,
	"cx": true, "cy": true, "r": true, "rx": true, "ry": true, "fx": true, "fy": true,
	"points": true, "offset": true, "stroke-width": true, "stroke-dasharray": true,
	"stroke-dashoffset": true, "stroke-miterlimit": true,
	"opacity": true, "fill-opacity": true, "stroke-opacity": true, "stop-opacity": true,
}

var (
	pelicanSVGNumbers     = regexp.MustCompile("^[0-9Ee+.,% \t\n-]+$")
	pelicanSVGPath        = regexp.MustCompile("^[0-9MmZzLlHhVvCcSsQqTtAaEe+., \t\n-]+$")
	pelicanSVGTransform   = regexp.MustCompile("^((matrix|translate|scale|rotate|skewX|skewY)\\([0-9Ee+., \t\n-]+\\)[, \t\n]*)+$")
	pelicanSVGColor       = regexp.MustCompile("^(#[0-9a-fA-F]{3,8}|rgb[a]?\\([0-9.,% \t]+\\)|hsl[a]?\\([0-9.,% \t-]+\\))$")
	pelicanSVGIdentifiers = map[string][]string{
		"fill-rule": {"nonzero", "evenodd"}, "clip-rule": {"nonzero", "evenodd"},
		"stroke-linecap": {"butt", "round", "square"}, "stroke-linejoin": {"miter", "round", "bevel"},
		"gradientUnits":    {"userSpaceOnUse", "objectBoundingBox"},
		"clipPathUnits":    {"userSpaceOnUse", "objectBoundingBox"},
		"maskUnits":        {"userSpaceOnUse", "objectBoundingBox"},
		"maskContentUnits": {"userSpaceOnUse", "objectBoundingBox"},
	}
)

func pelicanArtworkSVG(raw string) []byte {
	if len(raw) == 0 || len(raw) > pelicanSourceLimit {
		return nil
	}
	doc, err := html.Parse(strings.NewReader(raw))
	if err != nil {
		return nil
	}
	// Choose the largest illustration by geometry count, since HTML responses can
	// include small decorative SVG icons before the generated artwork.
	var artwork *html.Node
	mostShapes := 0
	for node := range doc.Descendants() {
		if node.Type != html.ElementNode || node.Namespace != "svg" || node.Data != "svg" {
			continue
		}
		shapes := 0
		for child := range node.Descendants() {
			switch child.Data {
			case "path", "circle", "ellipse", "rect", "line", "polygon", "polyline":
				if child.Type == html.ElementNode && child.Namespace == "svg" {
					shapes++
				}
			}
		}
		if shapes > mostShapes {
			artwork, mostShapes = node, shapes
		}
	}
	if artwork == nil || mostShapes > 2000 {
		return nil
	}

	ids := make(map[string]string)
	for node := range artwork.Descendants() {
		if node.Type != html.ElementNode || node.Namespace != "svg" || !pelicanSVGElements[node.Data] {
			continue
		}
		for _, attr := range node.Attr {
			if attr.Namespace == "" && attr.Key == "id" && attr.Val != "" {
				if _, exists := ids[attr.Val]; !exists {
					ids[attr.Val] = "s" + strconv.Itoa(len(ids)+1)
				}
			}
		}
	}

	clean := &html.Node{Type: html.ElementNode, Data: "svg", Namespace: "svg"}
	clean.Attr = append(clean.Attr, html.Attribute{Key: "xmlns", Val: pelicanSVGNamespace})
	copyPelicanArtwork(clean, artwork, ids, 0)
	var buf bytes.Buffer
	if html.Render(&buf, clean) != nil || buf.Len() > pelicanSourceLimit {
		return nil
	}
	return buf.Bytes()
}

func copyPelicanArtwork(dest, source *html.Node, ids map[string]string, depth int) {
	if depth >= 48 {
		return
	}
	for _, attr := range source.Attr {
		if attr.Namespace != "" {
			continue
		}
		if attr.Key == "style" {
			// Some artwork uses inline declarations rather than presentation
			// attributes. Parse just the permitted paint and geometry values.
			for property := range strings.SplitSeq(attr.Val, ";") {
				key, val, found := strings.Cut(property, ":")
				if found {
					addPelicanSVGAttribute(dest, strings.TrimSpace(key), val, ids)
				}
			}
			continue
		}
		addPelicanSVGAttribute(dest, attr.Key, attr.Val, ids)
	}
	for node := source.FirstChild; node != nil; node = node.NextSibling {
		if node.Type == html.ElementNode && node.Namespace == "svg" && pelicanSVGElements[node.Data] {
			child := &html.Node{Type: html.ElementNode, Data: node.Data, Namespace: "svg"}
			dest.AppendChild(child)
			copyPelicanArtwork(child, node, ids, depth+1)
		}
	}
}

func addPelicanSVGAttribute(node *html.Node, key, value string, ids map[string]string) {
	value = strings.TrimSpace(value)
	if key == "id" {
		value = ids[value]
	} else if local, ok := strings.CutPrefix(value, "url(#"); ok && strings.HasSuffix(local, ")") &&
		(key == "fill" || key == "stroke" || key == "clip-path" || key == "mask") {
		id := ids[strings.TrimSuffix(local, ")")]
		if id == "" {
			return
		}
		value = "url(#" + id + ")"
	} else if !validPelicanSVGAttribute(key, value) {
		return
	}
	if value == "" {
		return
	}
	for i := range node.Attr {
		if node.Attr[i].Key == key {
			node.Attr[i].Val = value
			return
		}
	}
	node.Attr = append(node.Attr, html.Attribute{Key: key, Val: value})
}

func validPelicanSVGAttribute(key, value string) bool {
	if pelicanSVGGeometry[key] {
		return pelicanSVGNumbers.MatchString(value)
	}
	switch key {
	case "d":
		return pelicanSVGPath.MatchString(value)
	case "transform", "gradientTransform":
		return pelicanSVGTransform.MatchString(value)
	case "fill", "stroke", "stop-color":
		switch value {
		case "none", "transparent", "black", "white", "gray", "grey", "red", "orange", "yellow", "green", "blue", "navy", "cyan", "purple", "brown", "pink":
			return true
		}
		return pelicanSVGColor.MatchString(value)
	default:
		for _, allowed := range pelicanSVGIdentifiers[key] {
			if value == allowed {
				return true
			}
		}
		return false
	}
}
