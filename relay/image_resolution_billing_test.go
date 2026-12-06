package relay

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOutboundImageCountAcceptsAdapterFieldsAndDefaults(t *testing.T) {
	tests := []struct {
		name    string
		body    string
		apiType int
		want    int
	}{
		{name: "default", body: `{}`, apiType: constant.APITypeOpenAI, want: 1},
		{name: "openai count", body: `{"n":3}`, apiType: constant.APITypeOpenAI, want: 3},
		{name: "siliconflow batch", body: `{"batch_size":4}`, apiType: constant.APITypeSiliconFlow, want: 4},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := outboundImageCount([]byte(tt.body), tt.apiType)
			require.NoError(t, err)
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestOutboundImageCountRejectsAmbiguousOrStreamingRequests(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{name: "invalid json", body: `{"n":`},
		{name: "array", body: `[]`},
		{name: "zero", body: `{"n":0}`},
		{name: "too many", body: fmt.Sprintf(`{"n":%d}`, dto.MaxImageN+1)},
		{name: "duplicate count", body: `{"n":2,"N":3}`},
		{name: "stream true", body: `{"stream":true}`},
		{name: "duplicate stream", body: `{"stream":false,"Stream":false}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := outboundImageCount([]byte(tt.body), constant.APITypeOpenAI)
			assert.Error(t, err)
		})
	}
}

func TestOutboundImageCountIgnoresFieldsOwnedByOtherAdapters(t *testing.T) {
	count, err := outboundImageCount([]byte(`{"n":2}`), constant.APITypeSiliconFlow)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	count, err = outboundImageCount([]byte(`{"batch_size":2}`), constant.APITypeOpenAI)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
}
