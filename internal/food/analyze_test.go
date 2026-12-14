package food

import (
	"encoding/json"
	"errors"
	"reflect"
	"testing"
)

func readLabel(t *testing.T, js string) (labelResponse, error) {
	t.Helper()
	var in labelRead
	if err := json.Unmarshal([]byte(js), &in); err != nil {
		t.Fatal(err)
	}
	return labelFromRead(in)
}

func TestLabelExactValues(t *testing.T) {
	out, err := readLabel(t, `{"has_nutrition_table":true,"name":"Skyr","brand":"Arla","per":"100g",
		"energy_kcal":62,"energy_kj":262,"protein":"11,0","carbohydrates":4,"fat":0.2,"fiber":null,"type":"food"}`)
	if err != nil {
		t.Fatal(err)
	}
	if out.Calories != 62 || out.Protein != 11 || out.Carbs != 4 || out.Fat != 0.2 || out.Basis != "per100" {
		t.Errorf("%+v", out)
	}
	if !reflect.DeepEqual(out.Missing, []string{"fiber"}) {
		t.Errorf("missing = %v", out.Missing)
	}
}

func TestLabelKJOnlyAndPerServing(t *testing.T) {
	out, err := readLabel(t, `{"has_nutrition_table":true,"name":"Bar","per":"serving","serving_size":40,
		"energy_kcal":null,"energy_kj":836.8,"protein":8,"carbohydrates":20,"fat":4,"fiber":2}`)
	if err != nil {
		t.Fatal(err)
	}
	// 836.8 kJ = 200 kcal per 40 g → 500 kcal per 100 g.
	if out.Calories != 500 || out.Protein != 20 || out.Fiber != 5 || len(out.Missing) != 0 {
		t.Errorf("%+v", out)
	}
}

func TestLabelNotReadable(t *testing.T) {
	for _, js := range []string{
		`{"has_nutrition_table":false,"name":"Plate"}`,
		`{"name":"x","energy_kcal":null,"protein":null}`,                 // nothing legible
		`{"has_nutrition_table":true,"per":"serving","energy_kcal":120}`, // portion size unknown
	} {
		if _, err := readLabel(t, js); !errors.Is(err, errNoLabel) {
			t.Errorf("%s: want errNoLabel, got %v", js, err)
		}
	}
}
