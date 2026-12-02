package service

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
)

// recoveryRoundTripper wraps HTTP/2 response bodies and closes the transport's
// idle connections after a known stale-connection read error. It preserves the
// original response and error behavior, and exposes the same idle-close action
// to callers of http.Client.CloseIdleConnections.
type recoveryRoundTripper struct {
	base      http.RoundTripper
	closeIdle func()
}

func wrapHTTP2Recovery(transport http.RoundTripper) http.RoundTripper {
	closeIdle := func() {}
	if closer, ok := transport.(interface{ CloseIdleConnections() }); ok {
		closeIdle = closer.CloseIdleConnections
	}
	return &recoveryRoundTripper{base: transport, closeIdle: closeIdle}
}

func (r *recoveryRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	resp, err := r.base.RoundTrip(req)
	if err != nil || resp == nil || resp.Body == nil {
		return resp, err
	}
	if resp.ProtoMajor == 2 {
		resp.Body = &responseBodyRecovery{body: resp.Body, onError: func(readErr error) {
			if isRecoverableHTTP2BodyError(readErr) {
				r.closeIdle()
			}
		}}
	}
	return resp, nil
}

func (r *recoveryRoundTripper) CloseIdleConnections() { r.closeIdle() }

// responseBodyRecovery observes read failures once while preserving the body
// contract. Closing or reading the wrapped body otherwise delegates unchanged.
type responseBodyRecovery struct {
	body    io.ReadCloser
	onError func(error)
	once    sync.Once
}

func (b *responseBodyRecovery) Read(p []byte) (int, error) {
	n, err := b.body.Read(p)
	if err != nil && !errors.Is(err, io.EOF) {
		b.once.Do(func() { b.onError(err) })
	}
	return n, err
}

func (b *responseBodyRecovery) Close() error { return b.body.Close() }

// isRecoverableHTTP2BodyError contains recognition of Go HTTP/2 transport
// failures here because those failures do not expose a public sentinel error.
// Keep the accepted message form narrow so unrelated body errors do not flush
// the client's idle connection pool.
func isRecoverableHTTP2BodyError(err error) bool {
	return errors.Is(err, io.ErrUnexpectedEOF) || strings.Contains(err.Error(), "http2: response body closed")
}
