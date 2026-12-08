package service

import (
	"bytes"
	"regexp"
	"strings"

	"golang.org/x/net/html"
)

// The outer preview serves a trusted document. Its frame-src restriction also
// prevents the srcdoc artwork from navigating its own frame to a network URL.
const PelicanArtworkCSP = "default-src 'none'; script-src 'unsafe-inline'; script-src-attr 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'self'; sandbox allow-scripts"

// PelicanArtwork contains only the checked HTML of a public showcase result.
type PelicanArtwork struct {
	HTML string
}

var (
	pelicanDocumentStart = regexp.MustCompile(`(?i)<!doctype\s+html\b|<(?:html|svg|canvas)[\s>]`)
	pelicanDocumentEnd   = regexp.MustCompile(`(?i)</html\s*>`)
	pelicanSensitiveText = regexp.MustCompile(`(?i)\b(?:sk-(?:ant-)?[a-z0-9_-]{16,}|bearer\s+[a-z0-9_-]{16,}|tosky|necoapi|moerouter|sub2api(?:[:.]|\b)|snow-(?:pool|newapi)-[a-z0-9.-]+|[0-9a-f]{24,})\b`)
	pelicanNetworkURL    = regexp.MustCompile(`(?i)\b(?:https?|wss?|ftp)://[^\s"'<>()]+|\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?\b`)
)

const pelicanBareLayout = "html,body{margin:0;height:100%}body{display:grid;place-items:center}svg,canvas{max-width:100%;max-height:100%}"

// This runs before the authored code. WebRTC sockets fall outside the ordinary
// CSP fetch directives, and artwork does not need the WebRTC APIs.
const pelicanDisableRTC = `for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCIceGatherer", "RTCIceTransport", "RTCDtlsTransport", "RTCSctpTransport"]) {
  Object.defineProperty(window, name, {value: undefined, configurable: false, writable: false});
}`

func sanitizePelicanArtwork(raw, key string, private []string) PelicanArtwork {
	if len(raw) > pelicanSourceLimit {
		return PelicanArtwork{}
	}
	start := pelicanDocumentStart.FindStringIndex(raw)
	if start == nil {
		return PelicanArtwork{}
	}
	bare := strings.HasPrefix(strings.ToLower(raw[start[0]:start[1]]), "<svg") ||
		strings.HasPrefix(strings.ToLower(raw[start[0]:start[1]]), "<canvas")
	raw = raw[start[0]:]
	if end := pelicanDocumentEnd.FindStringIndex(raw); end != nil {
		raw = raw[:end[1]]
	} else if fence := strings.LastIndex(raw, "```"); fence >= 0 {
		raw = raw[:fence]
	}

	// Screen literals in script and stylesheet sources as well as visible markup.
	// The upstream response itself contains no request configuration or credentials.
	decoded := html.UnescapeString(raw)
	lower := strings.ToLower(decoded)
	if (key != "" && strings.Contains(decoded, key)) || pelicanSensitiveText.MatchString(lower) {
		return PelicanArtwork{}
	}
	for _, name := range private {
		if strings.Contains(lower, name) {
			return PelicanArtwork{}
		}
	}
	for _, address := range pelicanNetworkURL.FindAllString(lower, -1) {
		switch address {
		case "http://www.w3.org/2000/svg", "http://www.w3.org/1999/xhtml", "http://www.w3.org/1999/xlink":
		default:
			return PelicanArtwork{}
		}
	}

	doc, err := html.Parse(strings.NewReader(raw))
	if err != nil {
		return PelicanArtwork{}
	}
	var head *html.Node
	hasDrawing := false
	var remove []*html.Node
	for node := range doc.Descendants() {
		if node.Type == html.CommentNode {
			remove = append(remove, node)
			continue
		}
		if node.Type != html.ElementNode {
			continue
		}
		switch strings.ToLower(node.Data) {
		case "head":
			head = node
		case "svg", "canvas":
			hasDrawing = true
		case "base", "embed", "frame", "frameset", "iframe", "link", "meta", "object", "portal", "fencedframe":
			remove = append(remove, node)
			continue
		case "script":
			for _, attr := range node.Attr {
				if attr.Key == "src" || attr.Key == "href" {
					remove = append(remove, node)
					break
				}
			}
		}
		attrs := node.Attr[:0]
		for _, attr := range node.Attr {
			name := strings.ToLower(attr.Key)
			switch name {
			case "src", "poster":
				value := strings.ToLower(strings.TrimSpace(attr.Val))
				if !strings.HasPrefix(value, "data:image/") && !strings.HasPrefix(value, "data:audio/") && !strings.HasPrefix(value, "data:video/") {
					continue
				}
			case "href":
				if !strings.HasPrefix(strings.TrimSpace(attr.Val), "#") {
					continue
				}
			case "action", "formaction", "ping", "srcdoc", "srcset", "target", "nonce":
				continue
			default:
				if strings.HasPrefix(name, "on") {
					continue
				}
			}
			attrs = append(attrs, attr)
		}
		node.Attr = attrs
	}
	if head == nil || !hasDrawing {
		return PelicanArtwork{}
	}
	for _, node := range remove {
		node.Parent.RemoveChild(node)
	}
	bootstrap := &html.Node{Type: html.ElementNode, Data: "script"}
	bootstrap.AppendChild(&html.Node{Type: html.TextNode, Data: pelicanDisableRTC})
	head.InsertBefore(bootstrap, head.FirstChild)
	if bare {
		style := &html.Node{Type: html.ElementNode, Data: "style"}
		style.AppendChild(&html.Node{Type: html.TextNode, Data: pelicanBareLayout})
		head.AppendChild(style)
	}
	if doc.FirstChild == nil || doc.FirstChild.Type != html.DoctypeNode {
		doc.InsertBefore(&html.Node{Type: html.DoctypeNode, Data: "html"}, doc.FirstChild)
	}
	var output bytes.Buffer
	if err := html.Render(&output, doc); err != nil || output.Len() > pelicanSourceLimit {
		return PelicanArtwork{}
	}
	return PelicanArtwork{HTML: output.String()}
}
