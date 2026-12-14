package food

import (
	"os"
	"strings"
	"testing"
)

func TestParseNevoCSVFixture(t *testing.T) {
	f, err := os.Open("testdata/nevo_sample.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	foods, err := ParseNevoCSV(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(foods) != 15 { // the units row is skipped
		t.Fatalf("got %d foods, want 15", len(foods))
	}
	byCode := map[int]NevoFood{}
	for _, f := range foods {
		byCode[f.Code] = f
	}

	banaan := byCode[90001]
	if banaan.NameNL != "Banaan" || banaan.NameEN != "Banana" || banaan.GroupNL != "Fruit" || banaan.GroupEN != "Fruit" {
		t.Errorf("names/groups: %+v", banaan)
	}
	// Decimal commas.
	if banaan.Calories != 88 || banaan.Protein != 1.2 || banaan.Fat != 0.3 || banaan.Carbs != 20.1 || banaan.Fiber != 1.9 || banaan.Sugar != 17.1 {
		t.Errorf("banaan values: %+v", banaan)
	}
	// Quoted empty value counts as 0.
	if skyr := byCode[90005]; skyr.Fiber != 0 || skyr.Protein != 11 {
		t.Errorf("skyr: %+v", skyr)
	}
	// Missing kcal falls back to kJ / 4.184; blank fiber is 0.
	if oj := byCode[90006]; oj.Calories != 44.9 || oj.Fiber != 0 {
		t.Errorf("orange juice: %+v", oj)
	}
	// Drinks: beverage group, per 100 ml, drink head word in name or synonym.
	// "Chocolade melk-" (milk chocolate) is not a drink.
	for code, want := range map[int]string{90006: "drink", 90011: "drink", 90012: "drink", 90015: "drink",
		90001: "food", 90009: "drink", 90013: "food", 90014: "food", 90003: "food"} {
		if got := byCode[code].Type; got != want {
			t.Errorf("%d %s: type %s, want %s", code, byCode[code].NameNL, got, want)
		}
	}
	// Synonyms: stored as written, searchable per alternative.
	if banaan.Synonym != "Bananen" || banaan.SearchSyn != "| bananen |" {
		t.Errorf("banaan synonym: %q %q", banaan.Synonym, banaan.SearchSyn)
	}
	if sap := byCode[90015]; sap.SearchSyn != "| appelsap | sap van appels |" {
		t.Errorf("sap synonym: %q", sap.SearchSyn)
	}
	// Accent-stripped search names; sodium mg → salt g.
	pate := byCode[90007]
	if pate.SearchNL != "pate" || pate.SearchEN != "pate" || pate.Salt != 1.8 {
		t.Errorf("pate: %+v", pate)
	}
}

func TestParseNevoCSVSemicolonWindows1252(t *testing.T) {
	// Semicolon-delimited, Windows-1252 encoded ("Paté" = 0xE9), columns in another
	// order, unit suffixes on the component headers, CRLF line endings.
	data := "NEVO-code;Engelse naam/Food name;Voedingsmiddelnaam/Dutch food name;ENERCC (kcal);PROT (g);CHO (g);FAT (g);FIBT (g)\r\n" +
		"12;Pate;Pat\xe9;309;12,0;2;28;\r\n" +
		"13;Water;Water;0;0;0;0;0\r\n"
	foods, err := ParseNevoCSV(strings.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if len(foods) != 2 {
		t.Fatalf("got %d foods", len(foods))
	}
	if foods[0].NameNL != "Paté" || foods[0].SearchNL != "pate" || foods[0].Protein != 12 || foods[0].Calories != 309 {
		t.Errorf("first row: %+v", foods[0])
	}
}

func TestParseNevoCSVRejectsUnknownFormat(t *testing.T) {
	if _, err := ParseNevoCSV(strings.NewReader("a,b,c\n1,2,3\n")); err == nil {
		t.Fatal("expected an error for a file without NEVO columns")
	}
}

func TestDetectDelimiter(t *testing.T) {
	cases := map[string]rune{
		"a|b|c":            '|',
		"a;b;c":            ';',
		"a\tb\tc":          '\t',
		"a,b,c":            ',',
		`"x;y;z",b,c`:      ',',
		"NEVO-code|Naam,x": '|',
	}
	for line, want := range cases {
		if got := detectDelimiter(line); got != want {
			t.Errorf("%q: got %q want %q", line, got, want)
		}
	}
}

func TestNormalizeText(t *testing.T) {
	if got := normalizeText("  Crème  FRAÎCHE "); got != "creme fraiche" {
		t.Errorf("got %q", got)
	}
	if len([]rune(accentFrom)) != len([]rune(accentTo)) {
		t.Error("accent tables must align for SQL translate()")
	}
}
