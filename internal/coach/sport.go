package coach

// sportExercises is the hand-written set for runners and cyclists (Dutch text,
// no videos). eq maps the legacy equipment variable names onto equipment rows.
func sportExercises(eq map[string]Equipment) []Exercise {
	bw, dbell, kbell := eq["bodyweight"], eq["dumbbell"], eq["kettlebell"]
	bands := eq["band"]
	return []Exercise{
		{
			Name:         "Single-Leg Romanian Deadlift",
			Description:  "Sta op één been, buig vanuit je heupen en laat je romp zakken terwijl je het andere been recht achter je houdt. Houd je rug neutraal en sta weer op vanuit je bilspier en hamstring.",
			SportBenefit: "Kracht in hamstrings en bilspieren, voorkomt hamstringblessures tijdens hardlopen en geeft stabiliteit in de pedaalpositie.",
			Equipment:    []Equipment{bw, dbell, kbell},
		},
		{
			Name:         "Bulgarian Split Squat",
			Description:  "Plaats één voet op een bankje achter je. Laat je heupen zakken totdat je voorste been in een hoek van 90 graden is gebogen. Duw jezelf terug naar de startpositie.",
			SportBenefit: "Unilaterale beenkracht en heupstabiliteit, vermindert onbalans tussen de benen en beschermt tegen blessures bij hardlopen en klimmen.",
			Equipment:    []Equipment{bw, dbell, kbell},
		},
		{
			Name:         "Step-Ups",
			Description:  "Plaats beide voeten op een bankje of step. Duw jezelf naar boven met je voorste been, houd je knie stabiel, en kom gecontroleerd weer naar beneden.",
			SportBenefit: "Kracht in quads en glutes, helpt bij het opvoeren van het tempo tijdens hardlopen en bij het uitdrijven van zware pedaalslagen.",
			Equipment:    []Equipment{bw, dbell, kbell},
		},
		{
			Name:         "Calf Raises",
			Description:  "Sta met je voeten op de bal van je voeten en duw jezelf omhoog totdat je kuiten volledig aangespannen zijn. Laat langzaam en gecontroleerd zakken.",
			SportBenefit: "Kuitkracht is cruciaal voor de afzet bij het hardlopen en helpt bij het behoud van pedaalkracht in de onderste fase van de traponzet.",
			Equipment:    []Equipment{bw, dbell, kbell},
		},
		{
			Name:         "Glute Bridge / Hip Thrust",
			Description:  "Ga op je rug liggen met gebogen knieën en voeten op de grond. Til je heupen omhoog totdat je romp in een rechte lijn staat van schouders tot knieën. Span je bilspieren hard aan.",
			SportBenefit: "Bilspieractivatie en heupextensie, essentieel voor kracht en energie-efficiëntie tijdens het hardlopen en het klimmen op de fiets.",
			Equipment:    []Equipment{bw, dbell, kbell},
		},
		{
			Name:         "Copenhagen Plank",
			Description:  "Ga op je zijligging in een plankpositie met je bovenste been op een bankje of step. Houd je heupen omhoog en je lichaam in een rechte lijn. Wissel na de helft van kant.",
			SportBenefit: "Versterkt de adductors en zijkant van de romp, een veelblessuregevoelig gebied voor hardlopers en fietsers die lang in zijwaartse stand blijven.",
			Equipment:    []Equipment{bw},
		},
		{
			Name:         "Side Plank",
			Description:  "Ga op je zij liggen, steun op je onderarm en tenen. Houd je heupen hoog en je lichaam in een rechte lijn. Wissel na 30-60 seconden van kant.",
			SportBenefit: "Zijwaartse rompstabiliteit en obliques, helpt bij het houden van een stabiele houding op de fiets en het voorkomen van zijwaartse instabiliteit bij hardlopen.",
			Equipment:    []Equipment{bw},
		},
		{
			Name:         "Dead Bug",
			Description:  "Ga op je rug liggen met je armen naar boven en je knieën gebogen op 90 graden. Laat tegelijkertijd de tegenovergestelde arm en het been zakken richting de grond, houd je onderrug goed aangespannen tegen de vloer.",
			SportBenefit: "Diepe core-stabiliteit en anti-extensie, voorkomt rugblessures door overmatige buiging bij hoge intensiteit en houdt de romp strak tijdens het peddelen.",
			Equipment:    []Equipment{bw},
		},
		{
			Name:         "Pallof Press",
			Description:  "Bevestig een weerstandsband op borsthoogte aan een steunpunt. Ga zijwaarts ten opzichte van het anker staan, houd de band met beide handen voor je borst en druk recht naar voren, waarbij je de rotatiekracht weerstaat. Breng de armen terug.",
			SportBenefit: "Anti-rotatie rompstabiliteit, helpt bij het houden van een neutrale wervelkolom tijdens lange trainingen en het verminderen van onderrugklachten bij hardlopers.",
			Equipment:    []Equipment{bands},
		},
		{
			Name:         "Clamshells met band",
			Description:  "Ga op je zij liggen met je knieën gebogen en de weerstandsband om je bovenste dijen. Houd je voeten samen en open je bovenste knie als een mossel (clamshell). Houd de positie kort vast en kom langzaam terug.",
			SportBenefit: "Versterkt de gluteus medius, een cruciale spier voor heupstabiliteit tijdens het hardlopen en het voorkomen van knie- en heupblessures bij het fietsen.",
			Equipment:    []Equipment{bw, bands},
		},
		{
			Name:         "Hip Flexor Stretch (Lunge Stretch)",
			Description:  "Ga in een diepe lungestand met je achterste knie op de grond. Laat je heupen zachtjes naar voren zakken en voel de streking in de buikspieren van het achterste been. Houd 30 seconden en wissel van kant.",
			SportBenefit: "Verbetert de mobiliteit van de heupflexoren, een veelvoorkomende oorzaak van onderrug- en kniepijn bij hardlopers en fietsers die lang in gebogen stand zitten.",
			Equipment:    []Equipment{bw},
		},
		{
			Name:         "Lateral Band Walks",
			Description:  "Plaats de weerstandsband om je bovenste dijen. Ga in een kwart-knieflexie (atleetpositie) en maak kleine stappen opzij, houd de spanning in de band behouden. Ga 10-15 stappen per kant.",
			SportBenefit: "Versterkt de gluteus medius en laterale heupspieren, essentieel voor zijwaartse stabiliteit bij het hardlopen en het voorkomen van knie-instabiliteit tijdens het fietsen.",
			Equipment:    []Equipment{bw, bands},
		},
	}
}
