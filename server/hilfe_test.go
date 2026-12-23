package main

import (
	"io"
	"net/http"
	"net/http/httptest"
)

func anfrage(methode, ziel string, rumpf io.Reader) *http.Request {
	r := httptest.NewRequest(methode, ziel, rumpf)
	r.Header.Set("X-Klassenplaner", "1")
	return r
}
