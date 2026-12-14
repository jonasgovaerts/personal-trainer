package food

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// withOFF points the Open Food Facts URLs at test servers for one test.
func withOFF(t *testing.T, product, search, legacy string) {
	t.Helper()
	p, s, l, pt, st := offProductURL, offSearchURL, offLegacySearch, offProductTimeout, offSearchTimeout
	offProductURL, offSearchURL, offLegacySearch = product, search, legacy
	offProductTimeout, offSearchTimeout = 500*time.Millisecond, 500*time.Millisecond
	t.Cleanup(func() {
		offProductURL, offSearchURL, offLegacySearch, offProductTimeout, offSearchTimeout = p, s, l, pt, st
	})
}

// unreachable is a closed local port: connections fail immediately.
const unreachable = "http://127.0.0.1:1/"

func TestFetchOFFProduct(t *testing.T) {
	var gotUA, gotFields string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotUA, gotFields = r.UserAgent(), r.URL.Query().Get("fields")
		switch strings.TrimPrefix(r.URL.Path, "/") {
		case "5449000000996":
			w.Write([]byte(`{"status":1,"product":{"code":"5449000000996","product_name":"Coca-Cola Original",
				"product_name_en":"Coca-Cola Original","product_name_nl":"Coca-Cola","brands":"Coca-Cola, The Coca-Cola Company",
				"categories_tags":["en:beverages","en:sodas"],"image_front_small_url":"https://images.example/front.200.jpg",
				"serving_quantity":"330","nutriments":{"energy-kj_100g":185,"carbohydrates_100g":10.9,"proteins_100g":0,"fat_100g":0}}}`))
		case "1111111111111": // no energy at all: junk, not cached
			w.Write([]byte(`{"status":1,"product":{"product_name":"Mystery","nutriments":{}}}`))
		case "2222222222222":
			w.WriteHeader(http.StatusNotFound)
			w.Write([]byte(`{"status":0,"status_verbose":"product not found"}`))
		default:
			w.WriteHeader(http.StatusInternalServerError)
		}
	}))
	defer srv.Close()
	withOFF(t, srv.URL+"/", unreachable, unreachable)

	p, err := fetchOFFProduct(context.Background(), "5449000000996")
	if err != nil {
		t.Fatal(err)
	}
	if gotUA != offUserAgent || !strings.Contains(gotFields, "nutriments") {
		t.Errorf("request: UA %q fields %q", gotUA, gotFields)
	}
	if p.Calories != 44.2 { // 185 kJ / 4.184
		t.Errorf("kJ fallback: %v", p.Calories)
	}
	if p.Type != "drink" || p.Brand != "Coca-Cola" || p.ServingGrams != 330 || p.Source != "off" {
		t.Errorf("product: %+v", p)
	}
	if nl := p.toProduct("nl"); nl.Name != "Coca-Cola" || nl.Basis != "per100" || nl.Source != "off" {
		t.Errorf("nl: %+v", nl)
	}
	if en := p.toProduct("en"); en.Name != "Coca-Cola Original" {
		t.Errorf("en: %+v", en)
	}

	for _, code := range []string{"1111111111111", "2222222222222"} {
		if _, err := fetchOFFProduct(context.Background(), code); !errors.Is(err, errOFFNotFound) {
			t.Errorf("%s: want not found, got %v", code, err)
		}
	}
	if _, err := fetchOFFProduct(context.Background(), "3333333333333"); err == nil || errors.Is(err, errOFFNotFound) {
		t.Errorf("HTTP 500 must be an outage, got %v", err)
	}
	// Never builds a URL from anything but digits.
	if _, err := fetchOFFProduct(context.Background(), "../../x"); !errors.Is(err, errOFFNotFound) {
		t.Errorf("non-digit barcode: %v", err)
	}
}

func TestFetchOFFProductUnreachable(t *testing.T) {
	withOFF(t, unreachable, unreachable, unreachable)
	_, err := fetchOFFProduct(context.Background(), "5449000000996")
	if err == nil || errors.Is(err, errOFFNotFound) {
		t.Fatalf("want a connection error, got %v", err)
	}
}

func TestUserRowKeepsItsName(t *testing.T) {
	b := BarcodeProduct{Name: "My cola", NameNL: "Coca-Cola", NameEN: "Coca-Cola Original", Source: "user"}
	if p := b.toProduct("nl"); p.Name != "My cola" || p.Source != "user" {
		t.Errorf("%+v", p)
	}
}

func TestSearchOFFFallsBackToLegacy(t *testing.T) {
	sal := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer sal.Close()
	var gotTerms string
	legacy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotTerms = r.URL.Query().Get("search_terms")
		w.Write([]byte(`{"products":[
			{"code":"5400119538442","product_name":"SKYR","product_name_nl":"Skyr","brands":"Delhaize","nutriments":{"energy-kcal_100g":62,"proteins_100g":11}},
			{"code":"1","product_name":"","nutriments":{"energy-kcal_100g":1}},
			{"code":"2","product_name":"No energy","nutriments":{}}]}`))
	}))
	defer legacy.Close()
	withOFF(t, unreachable, sal.URL, legacy.URL)

	got, err := searchOFF(context.Background(), `skyr" OR brands:x`, "nl", 10)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(gotTerms, `":`) {
		t.Errorf("query syntax not stripped: %q", gotTerms)
	}
	if len(got) != 1 || got[0].Name != "Skyr" || got[0].Protein != 11 || got[0].Source != "off" || got[0].Barcode != "5400119538442" {
		t.Errorf("results: %+v", got)
	}
}

func TestSearchOFFSearchalicious(t *testing.T) {
	sal := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("langs") != "nl,en" {
			t.Errorf("langs = %q", r.URL.Query().Get("langs"))
		}
		w.Write([]byte(`{"hits":[{"code":"2303327403560","product_name":"AH bio Kipfilet","brands":["xx:albert-heijn"],
			"categories":["en:meats"],"nutriments":{"energy-kcal_100g":110,"proteins_100g":24,"fat_100g":1.5}}],"count":1}`))
	}))
	defer sal.Close()
	withOFF(t, unreachable, sal.URL, unreachable)
	got, err := searchOFF(context.Background(), "kipfilet", "nl", 10)
	if err != nil || len(got) != 1 {
		t.Fatalf("got %+v, %v", got, err)
	}
	if got[0].Brand != "albert heijn" || got[0].Type != "food" || got[0].Calories != 110 {
		t.Errorf("%+v", got[0])
	}
}

func TestSearchOFFAllDown(t *testing.T) {
	withOFF(t, unreachable, unreachable, unreachable)
	if _, err := searchOFF(context.Background(), "skyr", "en", 10); err == nil {
		t.Fatal("want an error when both search endpoints are down")
	}
}

// Nutella once came back as a drink: the old substring check found "cola" in
// "en:chocolate-spreads". Fields as returned by the real v2 API.
func TestOFFTypeSpreadIsFood(t *testing.T) {
	p := offProduct{
		Code: "3017620422003", ProductName: "Nutella", ProductNameNL: "Nutella", ProductNameEN: "Nutella",
		GenericName: "Hazelnut And Cocoa Spread", Brands: stringOrList{"Ferrero", "Nutella"},
		CategoriesTags: stringOrList{"en:breakfasts", "en:desserts", "en:spreads", "en:sweet-spreads", "fr:pates-a-tartiner",
			"en:chocolate-spreads", "en:hazelnut-spreads", "en:cocoa-and-hazelnuts-spreads", "en:confectionary-based-spreads"},
		QuantityUnit: "g", ServingQuantityUnit: "g",
	}
	if got := offType(p); got != "food" {
		t.Errorf("Nutella type = %s", got)
	}
	// Without categories, only whole words in the name count.
	for name, want := range map[string]string{"Chocolate spread": "food", "Melkchocolade": "food", "Ice tea peach": "drink", "Steak": "food"} {
		if got := offType(offProduct{ProductName: name}); got != want {
			t.Errorf("%s: %s, want %s", name, got, want)
		}
	}
}
