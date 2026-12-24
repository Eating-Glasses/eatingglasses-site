// The sentences the app can put in a care team link: the only words the page at /r/ draws from a link.
// The page shows the app's own sentences and nothing else, so what it draws reads as the app wrote it.
// Sources, in the app repo: engine/clinicalSummary.js, utils/clinicianTiles.ts, engine/guidedActions.js (the first care team question). Patterns: # a number, [x] optional, {a|b} one of.
// ⛔ NEVER REMOVE OR NARROW AN ENTRY: links already sent must keep opening. New app wording is ADDED here, and is live on the site, BEFORE an app update sends it.
// The object is pure JSON: the app keeps the same object as utils/careShare/fixtures/viewer-sentences.json and its tests fail until every line it can write is here.
(function (sentences) {
  if (typeof module === "object" && module.exports) module.exports = sentences;
  else self.egSentences = sentences;
})(
{
 "observations": {
  "Nocturnal hypoglycemia": {
   "lines": [
    "Sustained sensor glucose <70 (>=15 min, compression artifacts excluded) on #/# nights (#%); # {event|events}[, ~# min total <70]; # Level-2 (<54 sustained >=15 min).[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]",
    "Sustained sensor glucose <70 (>=15 min, compression artifacts excluded) on #/# nights with readings (#%); # {event|events}[, ~# min total <70]; # Level-2 (<54 sustained >=15 min).[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]",
    "Sustained sensor glucose <70 (>=15 min, compression artifacts excluded) on # {night|nights}; # {event|events}[, ~# min total <70]; # Level-2 (<54 sustained >=15 min).[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]",
    "Typical onset ~{#:00|overnight}; lows concentrate ~{#:00|overnight}."
   ],
   "finding": "Counts are sustained CGM events per consensus (Battelino 2019, PMID 31177185; ADA 2026): general-adult targets are time <70 under 4%, time <54 under 1%."
  },
  "Hypoglycemia burden": {
   "lines": [
    "Time below 70: #%; # {sustained event|sustained events}[, ~# min total <70], # Level-2 (<54 sustained >=15 min)[; {clustering predominantly {overnight|morning|afternoon|evening|in the early hours}|biggest share of events {overnight|in the {early hours|morning|afternoon|evening}}}].[{ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch (event counts on this line exclude them).| Event counts on this line exclude compression-flagged readings.}][{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]"
   ],
   "finding": "Counts are sustained CGM events (>=15 min) per consensus (Battelino 2019): general-adult targets are <70 under 4%, <54 under 1%."
  },
  "Frequent hypoglycemia exposure": {
   "lines": [
    "# {episode|episodes} <54; time <70 #%; #% of lows nocturnal.[ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch.]"
   ],
   "finding": "Frequent and nocturnal hypoglycemia is associated with impaired awareness (ADA 2026). Awareness not formally assessed by Eating Glasses."
  },
  "Post-hypoglycemia rebound": {
   "lines": [
    "# {instance|instances} of a low (<70) followed by >180 within 2 hours.",
    "One possible reason is more carbohydrate than the low needed; the readings do not show what was taken or why (ADA 2026 15-15)."
   ],
   "finding": "One possible reason is more carbohydrate than the low needed, and another is a sensor reading low from pressure if a pump pauses insulin for it; the readings do not show what was taken, what the pump did or why (ADA 2026 15-15; smaller carbohydrate amounts noted for automated systems)."
  },
  "Overnight glucose trend": {
   "lines": [
    "Mean overnight slope # mg/dL per hour (#:00-#:00), averaged across all # nights{; # of those # moved in that direction.|.}"
   ]
  },
  "Morning rise around waking": {
   "lines": [
    "Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, on ~#% of mornings[ (pronounced)]. Wake-anchored windows, not fixed clock hours.",
    "Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, with the last 30 min of the 2 h no more than 10 mg/dL under the first 30, on ~#% of mornings[ (pronounced)]. Wake-anchored windows, not fixed clock hours.",
    "Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, with the last 30 min of the 2 h no more than 10 mg/dL under the first 30, on ~#% of mornings[ (pronounced)].[ #:00 to #:00 against #:00 to #:00.]",
    "In two insulin-pump trials (33 people with type 1, dawn defined by a rise in overnight insulin requirement, not by glucose), 52% met that definition (Ostrovski 2020, PMID 31630987). Eating Glasses counts a morning as risen when its wake-window mean exceeds its preceding-window mean by more than 10 mg/dL and the last 30 min of the wake window are not more than 10 mg/dL under the first 30 min. It surfaces this pattern only when that holds on at least 30% of the mornings read, on more of them than were up around the wake time and coming down by the end of that window, with a mean rise of at least 15 mg/dL that continues past the wake time: its own deliberately conservative detection floor for observation, not a cited clinical threshold."
   ],
   "finding": "In two insulin-pump trials (33 people with type 1, dawn defined by a rise in overnight insulin requirement, not by glucose), 52% met that definition (Ostrovski 2020, PMID 31630987). Eating Glasses counts a morning as risen when its wake-window mean exceeds its preceding-window mean by more than 10 mg/dL, and surfaces this pattern only when that holds on at least 30% of classified mornings with a mean rise of at least 15 mg/dL: its own deliberately conservative detection floor for observation, not a cited clinical threshold."
  },
  "Prolonged hyperglycemia": {
   "lines": [
    "# {episode|episodes} >180 lasting >3 h."
   ],
   "finding": "Infusion-site failure in insulin-pump users: 41.4% reported at least one failure per month in a self-reported survey (Hughes et al., Diabetes Technol Ther 2023, PMID 36856574)."
  },
  "Sustained nocturnal hyperglycemia": {
   "lines": [
    "Mean ~# mg/dL[ (#:00-#:00)]."
   ]
  },
  "Evening highs": {
   "lines": [
    "Mean ~# at #:00 vs ~# daytime; in-range #% that hour."
   ],
   "finding": "Post-meal walking lowered the post-meal rise ~59% in a 12-adult T1D crossover, using 33.5-minute walking bouts at 1.9 km/h (Manohar 2012, PMID 22875231)."
  },
  "Activity-associated nocturnal hypoglycemia": {
   "lines": [
    "Overnight low on #% of nights after higher-activity afternoons vs #% otherwise."
   ],
   "finding": "Late-onset post-exercise hypoglycemia, more frequent after afternoon than morning activity, is documented in T1D (Gomez et al., J Diabetes Sci Technol 2015, PMID 25555390); the overnight clustering above is from this patient's own data."
  },
  "Recent elevation": {
   "lines": [
    "Last-7-day mean ~# vs baseline ~# mg/dL."
   ]
  },
  "Low-glucose index": {
   "lines": [
    "{LBGI # ({minimal|low|moderate|high} band)|Depth-weighted low-glucose index computed for this window; the index value is not stated in this export}[; time below 70 over the same window #%].[ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch.]"
   ],
   "finding": "LBGI weights hypoglycemia by how deep it runs as well as how often, so a small time-below-70 share does not exclude a raised index. The index was validated in adults with insulin-dependent (type 1) diabetes against severe hypoglycemia (Kovatchev 1998, PMID 9802735: N=96). That paper classified patients by LBGI into low- (under 2.5), moderate- (2.5 to 5) and high- (above 5) risk groups, and those groups went on to report 0.4, 2.3 and 5.2 severe-hypoglycemia episodes respectively over the following six months (P = 0.001). The 2.5 and 5 boundaries of the band stated above are that paper's risk-group strata; the further split below 2.5 is Eating Glasses' own grouping. An index of exactly 5 is placed in the high band by this app, not in the moderate group named above. The strata were derived from self-monitored blood glucose, 135 +/- 53 readings per patient-month, rather than from CGM, so they are cited as that study's risk groups and not as CGM-validated thresholds, and this CGM-derived index is not presented as having that study's exact predictive performance. Those episode counts describe that study's cohort, not this patient. Eating Glasses surfaces this pattern at an index of 2.5 or above; electing that boundary as the app's observation floor is this app's decision."
  },
  "Clustering of hypoglycemic events": {
   "lines": [
    "{On # of # consecutive event pairs (#%) the next sustained low began within 24 h of the end of the previous one, across # sustained events (>=15 min under 70, compression artifacts excluded).|# consecutive event pairs had the next sustained low begin within 24 h of the end of the previous one.|Sustained lows recurred within 24 h of a previous low in this window.}[ Eating Glasses' coarse chance-level comparator, from the event count and window length alone, is #%; it is an input to Eating Glasses' firing floor, not a statistical test.]"
   ],
   "finding": "Antecedent hypoglycemia can blunt both the counter-regulatory response to, and the awareness of, a subsequent low (hypoglycemia-associated autonomic failure; Cryer 2005, PMID 16306382, a mechanism review: well established in type 1 diabetes, and it also affects those with advanced type 2 diabetes). The counts above are a retrospective description of this patient's own events, not a risk estimate. Eating Glasses surfaces this pattern only at 4 or more sustained events, at least 2 clustered pairs, a clustered share of at least 40%, and that share at least 1.5 times the larger of its chance-level comparator and 10%: its detection floors for observation, not cited clinical thresholds."
  },
  "Prolonged Level-2 hypoglycemia": {
   "lines": [
    "{Longest sustained stretch under 54: about # min (rounded to the nearest 10 min; compression artifacts excluded).|A sustained stretch under 54 was recorded in this window (compression artifacts excluded); its duration is not stated in this export.}[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]"
   ],
   "finding": "Sensor glucose sustained under 54 is the consensus Level-2 hypoglycemia definition (Battelino 2019, PMID 31177185). The duration of a single episode is not a consensus time-share metric and is not graded against a consensus target here. Eating Glasses surfaces this pattern when the longest such stretch reaches 30 minutes: its own detection floor for observation, not a cited clinical threshold."
  },
  "Prolonged hyperglycemia above 250": {
   "lines": [
    "{# {episode|episodes} above 250 spanning at least 3 h.|Episode(s) above 250 spanning at least 3 h were recorded in this window.}",
    "On the days the sensor reads every 15 minutes, readings up to # min apart are merged into one episode."
   ],
   "finding": "Time above 250 is a reported consensus CGM metric (Battelino 2019, PMID 31177185); that metric is a share of the window and sets no threshold for the length of a single episode. An episode here is the span from the first to the last sensor reading above 250 in a run where consecutive readings above 250 are no more than 15 min apart (or the longer gap stated in the facts above, for a sensor that reads every 15 minutes), so it can bridge brief returns below 250; the 3-hour span is Eating Glasses' own detection floor for observation, not a cited clinical threshold."
  },
  "Slower resolution of hyperglycemia": {
   "lines": [
    "{Median duration of episodes above 180 (each spanning at least 15 min): about # min over the last 7 recorded days[ across # {episode|episodes}], versus about # min over the earlier recorded days of the same window.|Episodes above 180 (each spanning at least 15 min) lasted longer over the last 7 recorded days[ across # {episode|episodes}] than over the earlier recorded days of the same window; the medians are not stated in this export.}",
    "On the days the sensor reads every 15 minutes, readings up to # min apart are merged into one episode."
   ],
   "finding": "This is a comparison of the patient against their own earlier episodes in the same window, and it is not graded against a consensus target. An episode here is the span from the first to the last sensor reading above 180 in a run where consecutive readings above 180 are no more than 15 min apart (or the longer gap stated in the facts above, for a sensor that reads every 15 minutes), so it can bridge brief returns below 180. Eating Glasses surfaces the pattern only when the recent median is at least 1.5 times the earlier median AND at least 45 minutes longer, over a window of at least 21 days carrying at least 5 earlier and 3 recent episodes: its detection floors for observation, not cited clinical thresholds."
  },
  "Already up by morning, then comes down": {
   "lines": [
    "On ~#% of mornings, glucose was already up at the wake time and coming down over the next 2 h: the 30 min around the wake time averaged {~#|more than 10} mg/dL higher than the 2 h ending 1 h before it, and the last 30 min of the 2 h were more than 10 mg/dL under the first 30. Wake-anchored windows, not fixed clock hours.",
    "On ~#% of mornings, glucose was already up at the wake time and coming down over the next 2 h: the 30 min around the wake time averaged {~#|more than 10} mg/dL higher than the 2 h ending 1 h before it, and the last 30 min of the 2 h were more than 10 mg/dL under the first 30.[ #:00 to #:00 against #:00 to #:00.]"
   ]
  },
  "Rise around waking": {
   "lines": [
    "Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, with the last 30 min of the 2 h no more than 10 mg/dL under the first 30, on ~#% of days[ (pronounced)]. Wake-anchored windows, not fixed clock hours.",
    "Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, with the last 30 min of the 2 h no more than 10 mg/dL under the first 30, on ~#% of days[ (pronounced)].[ #:00 to #:00 against #:00 to #:00.]"
   ],
   "finding": "In two insulin-pump trials (33 people with type 1, dawn defined by a rise in overnight insulin requirement, not by glucose), 52% met that definition (Ostrovski 2020, PMID 31630987). Eating Glasses counts a day as risen when its wake-window mean exceeds its preceding-window mean by more than 10 mg/dL and the last 30 min of the wake window are not more than 10 mg/dL under the first 30 min. It surfaces this pattern only when that holds on at least 30% of the days read, on more of them than were up around the wake time and coming down by the end of that window, with a mean rise of at least 15 mg/dL that continues past the wake time: its own deliberately conservative detection floor for observation, not a cited clinical threshold."
  },
  "Already up around the time of waking, then comes down": {
   "lines": [
    "On ~#% of days, glucose was already up at the wake time and coming down over the next 2 h: the 30 min around the wake time averaged {~#|more than 10} mg/dL higher than the 2 h ending 1 h before it, and the last 30 min of the 2 h were more than 10 mg/dL under the first 30. Wake-anchored windows, not fixed clock hours.",
    "On ~#% of days, glucose was already up at the wake time and coming down over the next 2 h: the 30 min around the wake time averaged {~#|more than 10} mg/dL higher than the 2 h ending 1 h before it, and the last 30 min of the 2 h were more than 10 mg/dL under the first 30.[ #:00 to #:00 against #:00 to #:00.]"
   ]
  }
 },
 "questions": [
  "Lows on ordinary nights with no trigger? Ask: \"what could be behind lows on nights with nothing unusual before them?\"",
  "Lows at the same time every day? Bring the exact time. Ask: \"can you look at that time of day?\"",
  "Not sure you always feel them anymore? Ask: \"can you talk with me about my hypoglycemia awareness?\"",
  "If an insulin correction came before the low, ask: \"can you help me understand what happens in the hours after my low?\"",
  "Drift shows up on your ordinary nights too? Bring the trend. Ask: \"my glucose drifts the same way on the nights I would call ordinary. Is that part of the same pattern?\"",
  "Bring the timing, how often, and whether the rise survived your earlier-dinner nights. Ask: \"my glucose rises into my early waking hours. Can you help me understand why?\"",
  "Highs stay up for hours? Ask: \"Is there a pattern to when my highs run long?\"",
  "Every dinner runs high overnight, whatever the size? Ask: \"what do the nights that stay high have in common?\"",
  "Spike tracks with dinner size? Ask: \"what do the evenings that spike have in common?\"",
  "Active nights keep ending low? Ask: \"can you help me understand why active days end in a low night?\"",
  "Elevation continues with no clear reason? Say: \"my glucose has been running higher than usual for several days without an obvious cause.\""
 ],
 "tiles": {
  "Date range": {
   "value": "{Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec} #[, #] to {Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec} #, #[ · # {day|days}]",
   "notes": [
    ""
   ]
  },
  "Time in range": {
   "value": "{#%|<0.1%}",
   "notes": [
    "#-# · patient-set range[ · not graded for this export]",
    "70-180 · general-adult target >70%",
    "70-180 · not graded for this export"
   ]
  },
  "Time in patient-set range": {
   "value": "{#%|<0.1%}",
   "notes": [
    "#-# · patient-set range[ · not graded for this export]"
   ]
  },
  "Tight range": {
   "value": "{#%|<0.1%}",
   "notes": [
    "70-140"
   ]
  },
  "Below range": {
   "value": "{#%|<0.1%}[ / {#%|<0.1%}]",
   "notes": [
    "<70 / <54 · general-adult target <4% / <1%[{ · counts every reading, incl. # of # under 70[ and # of # under 54] in a compression-shaped stretch; neither figure is graded| · <54 counts every reading, incl. # of # in a compression-shaped stretch; neither figure is graded| · artifact counts are absent from this export, so neither figure is graded}]",
    "<70 / <54 · not graded for this export[{ · counts every reading, incl. # of # under 70[ and # of # under 54] in a compression-shaped stretch; neither figure is graded| · <54 counts every reading, incl. # of # in a compression-shaped stretch; neither figure is graded}]"
   ]
  },
  "Above range": {
   "value": "{#%|<0.1%}[ / {#%|<0.1%}]",
   "notes": [
    ">180 / >250 · general-adult target <25% / <5%",
    ">180 / >250 · not graded for this export"
   ]
  },
  "Mean glucose": {
   "value": "#",
   "notes": [
    "mg/dL"
   ]
  },
  "GMI": {
   "value": "#%",
   "notes": [
    "≈ A1c proxy"
   ]
  },
  "Variability": {
   "value": "#%",
   "notes": [
    "CV · general-adult target at or under 36%",
    "CV · not graded for this export"
   ]
  }
 }
}
);
