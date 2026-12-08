package service

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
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

const pelicanDocumentCSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts"

var (
	pelicanAllowedHTML = map[string]bool{
		"div": true, "span": true, "p": true, "section": true, "article": true,
		"header": true, "footer": true, "main": true, "h1": true, "h2": true,
		"h3": true, "h4": true, "h5": true, "h6": true, "strong": true, "em": true,
		"b": true, "i": true, "small": true, "br": true, "hr": true, "ul": true,
		"ol": true, "li": true, "canvas": true, "svg": true, "g": true,
		"defs": true, "path": true, "circle": true, "ellipse": true, "lineargradient": true, "radialgradient": true,
		"line": true, "polygon": true, "polyline": true, "text": true, "tspan": true,
		"textpath": true, "stop": true,
		"clippath": true, "mask": true, "filter": true, "fegaussianblur": true,
		"fecolormatrix": true, "feoffset": true, "feblend": true, "fecomposite": true,
		"feflood": true, "femerge": true, "femergenode": true, "feturbulence": true,
		"fedisplacementmap": true, "animate": true, "animatetransform": true,
		"animatemotion": true, "set": true, "style": true,
	}
	pelicanBlockedHTML = map[string]bool{
		"iframe": true, "frame": true, "object": true, "embed": true,
		"foreignobject": true, "form": true, "input": true, "button": true,
		"textarea": true, "select": true, "option": true, "video": true, "audio": true,
		"title": true, "desc": true, "metadata": true, "link": true, "base": true,
	}
	pelicanHTMLNames = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9:_-]{0,127}$`)
	pelicanSafeImage = regexp.MustCompile(`(?i)^data:image/(?:png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$`)
	pelicanCSSURL    = regexp.MustCompile(`(?i)url\(\s*['"]?([^'")\s]+)['"]?\s*\)`)
	pelicanCSSImport = regexp.MustCompile(`(?i)@import\s+[^;]+;`)
	pelicanDataValue = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 ._:#(),%+-]{0,127}$`)
)

const pelicanStorageBootstrap = `(()=>{const memory=new Map();const storage={getItem:key=>memory.has(String(key))?memory.get(String(key)):null,setItem:(key,value)=>memory.set(String(key),String(value)),removeItem:key=>memory.delete(String(key)),clear:()=>memory.clear(),key:index=>Array.from(memory.keys())[index]??null};window.__pelicanLocalStorage=storage;window.__pelicanSessionStorage=storage})();`

// pelicanArtworkHTML retains artwork styles and inline animation code while
// constraining every document to a network-isolated, script sandbox.
func pelicanArtworkHTML(raw string) []byte {
	if len(raw) == 0 || len(raw) > pelicanSourceLimit {
		return nil
	}
	document, err := html.Parse(strings.NewReader(raw))
	if err != nil {
		return nil
	}
	ids := make(map[string]string)
	for node := range document.Descendants() {
		if node.Type != html.ElementNode {
			continue
		}
		for _, attribute := range node.Attr {
			if strings.EqualFold(attribute.Key, "id") && attribute.Val != "" {
				ids[attribute.Val] = pelicanSafeReference(attribute.Val)
			}
		}
	}
	for node := range document.Descendants() {
		for index := range node.Attr {
			for original, safe := range ids {
				node.Attr[index].Val = strings.ReplaceAll(node.Attr[index].Val, original, safe)
			}
		}
		if node.Type == html.TextNode {
			for original, safe := range ids {
				node.Data = strings.ReplaceAll(node.Data, original, safe)
			}
		}
	}

	head := &html.Node{Type: html.ElementNode, Data: "head"}
	body := &html.Node{Type: html.ElementNode, Data: "body"}
	scripts := make([]*html.Node, 0, 2)
	for node := range document.Descendants() {
		if node.Type == html.ElementNode && node.Data == "head" {
			for child := node.FirstChild; child != nil; child = child.NextSibling {
				if child.Type == html.ElementNode && child.Data == "style" {
					appendPelicanNodes(head, child)
				}
				if child.Type == html.ElementNode && child.Data == "script" && pelicanInlineScript(child) {
					scripts = append(scripts, child)
				}
			}
			break
		}
	}
	for node := range document.Descendants() {
		if node.Type == html.ElementNode && node.Data == "body" {
			for child := node.FirstChild; child != nil; child = child.NextSibling {
				appendPelicanNodes(body, child)
			}
			break
		}
	}
	for _, script := range scripts {
		appendPelicanNodes(body, script)
	}

	head.AppendChild(&html.Node{
		Type:       html.ElementNode,
		Data:       "style",
		FirstChild: &html.Node{Type: html.TextNode, Data: "html,body{margin:0;min-width:100%;min-height:100%;overflow:hidden}body{width:100vw;height:100vh}svg{max-width:100%;max-height:100%}"},
	})
	body.InsertBefore(&html.Node{
		Type:       html.ElementNode,
		Data:       "script",
		FirstChild: &html.Node{Type: html.TextNode, Data: pelicanStorageBootstrap},
	}, body.FirstChild)
	root := &html.Node{Type: html.ElementNode, Data: "html"}
	root.AppendChild(head)
	root.AppendChild(body)
	var output bytes.Buffer
	output.WriteString("<!doctype html><html><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"")
	output.WriteString(html.EscapeString(pelicanDocumentCSP))
	output.WriteString("\">")
	for child := head.FirstChild; child != nil; child = child.NextSibling {
		if html.Render(&output, child) != nil {
			return nil
		}
	}
	output.WriteString("</head><body>")
	for child := body.FirstChild; child != nil; child = child.NextSibling {
		if html.Render(&output, child) != nil {
			return nil
		}
	}
	output.WriteString("</body></html>")
	if output.Len() > pelicanSourceLimit {
		return nil
	}
	return output.Bytes()
}

func pelicanSafeReference(value string) string {
	sum := sha256.Sum256([]byte(value))
	return "p" + hex.EncodeToString(sum[:])[:16]
}

func appendPelicanNodes(destination, source *html.Node) {
	if source.Type == html.ElementNode {
		if pelicanBlockedHTML[strings.ToLower(source.Data)] || strings.EqualFold(source.Data, "meta") ||
			strings.EqualFold(source.Data, "link") || strings.EqualFold(source.Data, "base") {
			return
		}
		if strings.EqualFold(source.Data, "script") {
			if pelicanInlineScript(source) {
				node := &html.Node{Type: html.ElementNode, Data: "script"}
				for _, attribute := range source.Attr {
					if strings.EqualFold(attribute.Key, "type") && strings.EqualFold(attribute.Val, "module") {
						node.Attr = append(node.Attr, html.Attribute{Key: "type", Val: "module"})
					}
				}
				for child := source.FirstChild; child != nil; child = child.NextSibling {
					if child.Type == html.TextNode {
						node.AppendChild(&html.Node{Type: html.TextNode, Data: pelicanScriptText(child.Data)})
					}
				}
				destination.AppendChild(node)
			}
			return
		}
		if strings.EqualFold(source.Data, "style") {
			style := &html.Node{Type: html.ElementNode, Data: "style"}
			if source.FirstChild != nil && source.FirstChild.Type == html.TextNode {
				css := pelicanCSSImport.ReplaceAllString(source.FirstChild.Data, "")
				css = pelicanCSSURL.ReplaceAllStringFunc(css, func(value string) string {
					match := pelicanCSSURL.FindStringSubmatch(value)
					if len(match) != 2 {
						return "none"
					}
					url := strings.TrimSpace(match[1])
					if strings.HasPrefix(url, "#") || strings.HasPrefix(strings.ToLower(url), "data:image/") {
						return value
					}
					return "none"
				})
				style.AppendChild(&html.Node{Type: html.TextNode, Data: css})
			}
			destination.AppendChild(style)
			return
		}
		name := strings.ToLower(source.Data)
		if !pelicanAllowedHTML[name] {
			for child := source.FirstChild; child != nil; child = child.NextSibling {
				appendPelicanNodes(destination, child)
			}
			return
		}
		node := &html.Node{Type: html.ElementNode, Data: name, Namespace: source.Namespace}
		for _, attribute := range source.Attr {
			if attribute.Namespace != "" || !pelicanHTMLNames.MatchString(attribute.Key) {
				continue
			}
			key := strings.ToLower(attribute.Key)
			value := strings.TrimSpace(attribute.Val)
			if strings.HasPrefix(key, "on") || key == "srcdoc" || key == "srcset" || key == "xmlns" ||
				key == "nonce" || key == "integrity" || key == "form" || key == "action" {
				continue
			}
			if strings.HasPrefix(key, "data-") && (!pelicanDataValue.MatchString(value) ||
				strings.Contains(value, "://") || strings.Contains(value, "sk-") ||
				strings.Contains(strings.ToLower(key), "key") || strings.Contains(strings.ToLower(key), "account") ||
				strings.Contains(strings.ToLower(key), "provider") || strings.Contains(strings.ToLower(key), "group")) {
				continue
			}
			if key == "href" || key == "xlink:href" {
				if !strings.HasPrefix(value, "#") {
					continue
				}
			}
			if key == "src" {
				if !pelicanSafeImage.MatchString(value) || len(value) > 256<<10 {
					continue
				}
			}
			if key == "style" {
				value = pelicanCSSImport.ReplaceAllString(value, "")
				value = pelicanCSSURL.ReplaceAllStringFunc(value, func(cssURL string) string {
					match := pelicanCSSURL.FindStringSubmatch(cssURL)
					if len(match) == 2 && strings.HasPrefix(strings.TrimSpace(match[1]), "#") {
						return cssURL
					}
					return "none"
				})
			}
			if key != "id" && key != "class" && key != "style" && key != "src" &&
				!pelicanSVGGeometry[key] &&
				!strings.HasPrefix(key, "data-") &&
				!strings.HasPrefix(key, "aria-") && key != "preserveaspectratio" &&
				key != "fill" && key != "stroke" && key != "stop-color" &&
				key != "fill-rule" && key != "clip-rule" && key != "clip-path" &&
				key != "mask" && key != "transform" && key != "gradienttransform" &&
				key != "stroke-linecap" && key != "stroke-linejoin" && key != "stroke-dasharray" &&
				key != "stroke-dashoffset" && key != "opacity" && key != "fill-opacity" &&
				key != "stroke-opacity" && key != "stop-opacity" && key != "filter" &&
				key != "font-size" && key != "font-family" && key != "font-weight" &&
				key != "text-anchor" && key != "dominant-baseline" && key != "offset" &&
				key != "gradientunits" && key != "clippathunits" && key != "maskunits" &&
				key != "maskcontentunits" && key != "viewbox" && key != "width" &&
				key != "height" && key != "role" && key != "type" && key != "x" &&
				key != "y" && key != "cx" && key != "cy" && key != "r" &&
				key != "rx" && key != "ry" && key != "x1" && key != "x2" &&
				key != "y1" && key != "y2" && key != "points" && key != "d" &&
				key != "startoffset" && key != "pathlength" && key != "begin" &&
				key != "dur" && key != "end" && key != "repeatcount" && key != "attributename" &&
				key != "attributetype" && key != "values" && key != "keytimes" &&
				key != "keysplines" && key != "calcmode" && key != "additive" &&
				key != "accumulate" && key != "from" && key != "to" && key != "by" &&
				key != "operator" && key != "in" && key != "in2" && key != "result" &&
				key != "stddeviation" && key != "mode" && key != "flood-color" &&
				key != "flood-opacity" && key != "xchannelselector" && key != "ychannelselector" &&
				key != "basefrequency" && key != "numoctaves" && key != "seed" &&
				key != "stitchtiles" && key != "edgemode" && key != "scale" &&
				key != "pointsatx" && key != "pointsaty" && key != "pointsatz" &&
				key != "surfacescale" && key != "diffuseconstant" && key != "specularconstant" &&
				key != "specularexponent" && key != "limitingconeangle" && key != "lightings-color" &&
				key != "viewtarget" && key != "panose-1" && key != "unicode" && key != "glyph-name" {
				continue
			}
			if key == "src" || key == "href" || key == "xlink:href" {
				value = strings.TrimSpace(value)
			}
			node.Attr = append(node.Attr, html.Attribute{Key: key, Val: value})
		}
		destination.AppendChild(node)
		for child := source.FirstChild; child != nil; child = child.NextSibling {
			appendPelicanNodes(node, child)
		}
		return
	}
	if source.Type == html.TextNode {
		destination.AppendChild(&html.Node{Type: html.TextNode, Data: source.Data})
	}
}

func pelicanInlineScript(script *html.Node) bool {
	for _, attribute := range script.Attr {
		if strings.EqualFold(attribute.Key, "src") || strings.EqualFold(attribute.Key, "href") ||
			strings.EqualFold(attribute.Key, "xlink:href") {
			return false
		}
	}
	return true
}

func pelicanScriptText(value string) string {
	value = regexp.MustCompile(`\blocalStorage\b`).ReplaceAllString(value, "__pelicanLocalStorage")
	return regexp.MustCompile(`\bsessionStorage\b`).ReplaceAllString(value, "__pelicanSessionStorage")
}
