package service

import (
	"errors"
	"io"
	"net/http"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type recoveryTestBody struct{}

func (recoveryTestBody) Read([]byte) (int, error) {
	return 0, errors.New("http2: response body closed")
}
func (recoveryTestBody) Close() error { return nil }

type recoveryTestTransport struct{}

func (recoveryTestTransport) RoundTrip(*http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: 200, ProtoMajor: 2, Body: recoveryTestBody{}}, nil
}

func TestRecoveryRoundTripperClosesIdleHTTP2ConnectionsOnBodyError(t *testing.T) {
	var closes atomic.Int32
	rt := &recoveryRoundTripper{base: recoveryTestTransport{}, closeIdle: func() { closes.Add(1) }}
	resp, err := rt.RoundTrip(&http.Request{})
	require.NoError(t, err)
	_, err = io.ReadAll(resp.Body)
	assert.ErrorContains(t, err, "response body closed")
	assert.Equal(t, int32(1), closes.Load())
}

func TestIsRecoverableHTTP2BodyError(t *testing.T) {
	tests := []struct {
		name string
		err  error
		want bool
	}{
		{name: "closed response body", err: errors.New("http2: response body closed"), want: true},
		{name: "unexpected EOF sentinel", err: io.ErrUnexpectedEOF, want: true},
		{name: "ordinary body error", err: errors.New("invalid response payload"), want: false},
		{name: "clean EOF", err: io.EOF, want: false},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			assert.Equal(t, test.want, isRecoverableHTTP2BodyError(test.err))
		})
	}
}
