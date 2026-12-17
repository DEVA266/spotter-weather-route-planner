# Seven-minute walkthrough

## 0:00–0:45 | Introduce the decision
Open the hosted app. Explain that the job is to compare weather exposure along a driver's future path. Identify the simulated sample explicitly. With live credentials, use New trip and select two autocomplete results.

## 0:45–1:45 | Plan a trip
Check the displayed time zone. Set a near-future departure, 38,000 lb and 25-mile checkpoints. Select Find routes. Compare the best option with the fastest by time, miles and risk. Explain any missing alternatives honestly.

## 1:45–3:00 | Inspect the road
Pick a different route and select a colored checkpoint. Show its projected arrival and the weather used for scoring. Step through adjacent checkpoints. Show risk segment and checkpoint visibility controls. Explain why the last interval can be shorter.

## 3:00–4:00 | Explain weather and load
Use the sample via Fort Wayne and inspect the windy stretch. Change the load to 40,001 lb and recalculate. A checkpoint at 35–<45 mph changes from High to Severe. If the weather differs, show the matching deterministic wind test. Explain the hard No Travel veto.

## 4:00–5:00 | Explore the forecast
Switch layers and play the timeline. Jump to +24 and +48 hours. The backdrop changes while the ETA-based trip result stays fixed. Briefly show the Network panel to demonstrate local playback.

## 5:00–6:20 | Show engineering decisions
Open backend/planner/domain.py and walk through progress interpolation, midpoint exposure, distance weighting and the ranking tuple. Open trip.py and providers.py to show batching, caching and the separate corridor request.

## 6:20–7:00 | Verify and conclude
Show the passing Django and Playwright runs. Mention unknown coverage and the provider forecast horizon. Finish on the selected route and its explanation. Put the hosted URL and repository URL in the video description.
