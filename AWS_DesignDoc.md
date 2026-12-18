# WinterRoute
## Coding-agent design brief · AWS Winter Hacks · December 17–20, 2026

**Product promise.** A student travelling home for winter break has a 20-minute connection. WinterRoute tells them how much delay that connection can absorb, estimates the chance of missing it, and shows what a later arrival buys them in reliability. A fog update triggers a fresh comparison while the traveler can still change plans.

**Demo target.** On the same saved journey, show the original connection moving from 5% to 75% modeled miss risk. Recommend a later service at 15% risk and explain the tradeoff: 30 minutes later for a 60-percentage-point reduction. These are exact acceptance values for the synthetic fixture below. Public screens and screenshots must label the timetable and probabilities as simulated.

### 1. Owners and first handoffs

| Owner | Responsibilities | First handoff |
|---|---|---|
| **Sandeep · Backend and AWS** | Own the FastAPI contract, Lambda deployment, API Gateway, DynamoDB journey state and disruption handling. Integrate Rudransh’s engine, publish the test URL and handle concurrent updates. | Thursday: publish an example API response and deploy a health endpoint. Friday: Ananya and Saif can create, save and reload a real evaluation. |
| **Rudransh · Core algorithm** | Own the timetable schema, delay distributions, transfer feasibility, time-dependent route search, ranking, explanations and baseline evaluation. Expose a pure Python entry point. | Thursday: deliver the timetable and one input/output pair to Sandeep and Ananya. Friday: pass the exact normal and fog risk tests. |
| **Ananya · Frontend and UI** | Own the journey form, timeline, risk comparison, disruption control, alternative selection and accessible mobile layout. Render the API’s explanation fields and uncertainty labels. | Thursday: render the shared fixture. Friday: complete the normal journey using Sandeep’s endpoint. |
| **Saif · QA, README, demo and submission** | Own independent acceptance cases, browser tests, benchmark reproduction, README, writeup, demo video and submission links. | Thursday: turn section 3 into a repeatable demo script. Friday: run the deployed flow from a clean browser. Saturday: rehearse and capture test evidence. |

### 2. Weekend scope

One rail corridor, one travel date per search, and journeys with at most one interchange. Offer station choices, an earliest departure time and a configurable minimum transfer time (default eight minutes). Include a direct option if the timetable has one. The traveler sees candidate journeys, saves a choice, compares a recommended alternative after a disruption and explicitly accepts a switch. Keep the first leg fixed when replanning a journey already in progress.

Use a versioned synthetic timetable and two discrete inbound arrival-delay profiles. The forecast update is a replayable scenario selected in the UI. A successful update must automatically re-evaluate the journey. Add a live feed only after the recorded flow passes. Ticket availability, bookings, notifications to actual travelers and predictions trained on real railway records are outside the MVP. Use service IDs that clearly identify the demo.

### 3. Golden journey for all four owners

Fixture ID: winter-corridor-v1. All services below are fictional. Use December 19, 2026, and display IST. Store timestamps with an explicit offset. Use stable station IDs DEL, AGR and GWL and display Delhi, Agra and Gwalior. Search Delhi to Gwalior from 07:30. Use the same inbound service in both candidates.

| Service | Leg | Departure | Arrival |
|---|---|---:|---:|
| DEMO-101 | Delhi → Agra | 08:00 | 10:00 |
| DEMO-201 | Agra → Gwalior | 10:20 | 12:00 |
| DEMO-202 | Agra → Gwalior | 10:50 | 12:30 |

| Inbound delay at Agra | Normal probability | Dense-fog probability |
|---:|---:|---:|
| 0 minutes | 80% | 0% |
| 10 minutes | 15% | 25% |
| 25 minutes | 5% | 60% |
| 50 minutes | 0% | 15% |

The original train departs 20 minutes after scheduled arrival. With an eight-minute walk, the traveler can absorb **12 minutes** of inbound delay. The later connection can absorb **42 minutes**. Assume the onward trains depart on schedule and the traveler can board exactly at the cutoff. Keep this assumption visible in the risk details. The model estimates connection failure; destination arrival times are scheduled times conditional on making the connection.

| Action | Selected itinerary | Expected output |
|---|---|---|
| Create journey in normal conditions | 101 + 201 | 5% miss risk versus 0% for 101 + 202. Both meet the 20% risk threshold, so recommend the 12:00 arrival. |
| Apply fog update | 101 + 201 remains selected | Show 75% on current journey and 15% on alternative. Flag the current connection and recommend the 12:30 arrival. |
| Accept alternative | 101 + 202 | Show 15% miss risk and the later departure. Preserve the fog profile and original journey for comparison. |
| Refresh or reopen saved journey | 101 + 202 | Same selection, scenario and revision. No duplicate disruption or silent switch. |

### 4. Engine contract and algorithm

Implement `evaluate(timetable, query, scenario, locked_first_leg=None) -> Evaluation`. The engine consumes plain typed objects and has no network, clock or database dependency. Validate station references, chronological service times, nonnegative integer delays and profile probabilities that sum to one. Prefer integer basis points internally (10,000 = 100%) so exact thresholds and ties are reproducible.

1. Index dated service legs by origin and sort by departure time. Enumerate direct legs and onward departures reachable after scheduled arrival plus minimum transfer. Reject repeated stations, journeys departing before the query and transfers below the minimum. Compare full timestamps so crossing midnight works. When the inbound service is locked, keep it eligible even if its departure is in the past and filter onward services already departed as of the update time.
2. For each connection compute slack = scheduled onward departure − scheduled inbound arrival − minimum transfer. Miss risk is the sum of probabilities for inbound delays **strictly greater** than slack. Use exact enumeration of the discrete distribution. A direct service has no transfer exposure; display “Direct service” and its scheduled arrival. This model makes no claim about direct-service punctuality.
3. Rank candidates with risk at or below 20% by earliest scheduled destination arrival, then lower risk, then stable service IDs. If none meet the threshold, recommend the lowest-risk feasible itinerary, label it above threshold and show its risk. On ties use earliest arrival then IDs. If no onward service remains, return an empty alternative list with the reason.
4. Return the chosen and recommended IDs separately, all candidate legs, arrival times, buffer, transfer time, slack, miss risk, threshold result, scenario and data version. Build explanations from these values. Example: “You need 8 minutes to transfer. A delay over 12 minutes would make you miss DEMO-201.”
5. A disruption changes the applicable distribution on the incoming leg. Re-evaluate all still-feasible onward choices in one call. Only the traveler’s accept action changes their selected route.

### 5. Service, state and AWS deployment

Deploy the Next.js static frontend and a Python API behind API Gateway HTTP API and Lambda. A small FastAPI app with a Lambda adapter can also run locally with Uvicorn. Bundle the versioned timetable and distributions with the engine. Persist saved journeys in DynamoDB. Use AWS SAM for the API, Lambda, role, logs and table. Deploy the static export using the team’s available frontend host and configure the API URL per environment. Allow the deployed frontend origin and the local development origin.

For the MVP, a disruption command invokes re-evaluation immediately inside Lambda. If time permits, deliver scenario updates from EventBridge to the same handler and publish an SNS alert on a crossing from within threshold to above it. A meaningful AWS demo already exists once a Lambda processes the event and DynamoDB preserves its effect across a refresh.

| Route | Request | Response / effect |
|---|---|---|
| GET /health | — | Status and dataset version |
| GET /stations | — | Valid station IDs and display names |
| POST /journeys | origin_id, destination_id, earliest_departure, transfer_minutes | 201 with new journey ID, revision 1, normal scenario and evaluation. Initially select the recommended journey if available. |
| GET /journeys/{id} | — | Saved journey, selection and evaluation |
| POST /journeys/{id}/disruptions | event_id, expected_revision, scenario, as_of timestamp | Re-evaluate with saved inbound leg locked. Return new revision, current risk, alternatives and recommendation. |
| POST /journeys/{id}/selection | expected_revision, itinerary_id | Persist one currently feasible itinerary from the saved evaluation and return the updated journey. |

Example of the fields Ananya needs from a successful fog update (abbreviated):

~~~json
{
  "revision": 2, "scenario": "dense_fog", "data_mode": "simulated",
  "selected_id": "101-201", "recommended_id": "101-202",
  "options": [
    {"id":"101-201","arrival":"2026-12-19T12:00:00+05:30","slack_minutes":12,"miss_risk_bps":7500},
    {"id":"101-202","arrival":"2026-12-19T12:30:00+05:30","slack_minutes":42,"miss_risk_bps":1500}
  ]
}
~~~

Use a random journey ID as the partition key. Persist the query, initial and selected itineraries, evaluated options, profile, as-of time, data version, revision and processed event IDs in a bounded demo record. Update using a DynamoDB condition on the previous revision. On conflict, reload: a repeated event ID with identical payload returns the current journey without reapplying it; a changed payload with the same ID or a genuinely stale edit returns 409. Reject older scenario timestamps. Serialize selection against the same revision so an old browser tab cannot accept a superseded recommendation. Return 422 for invalid input, 404 for unknown journeys, and 200 with an explicit empty result for a valid search with no service. Keep the public demo synthetic and anonymous. Scope the Lambda role to its table, set API throttling, and record solve time, revision and scenario in logs.

### 6. Interface and failure states

The first screen should answer three questions in order: **Will I make my connection? Why did the estimate change? What can I take instead?** Start with the demo journey prefilled. Show a single timeline with station names and local times, the transfer walk and a numeric risk. Place “Simulated timetable and delay estimates” beside the estimate. On the demo control, label the action “Simulate dense fog” and use 09:30 IST as the fixture update time.

After the update, keep the selected route visible alongside “Take the 10:50 connection.” Show risk before and after switching, the 30-minute arrival tradeoff and the action to accept. Include text labels for risk and a keyboard-operable form. On a failed update keep the last successful result and offer retry. On 409 refresh the journey before offering the action again. Provide explicit states for a direct service, an unreachable destination and an above-threshold best option.

### 7. Tests and evidence

| Owner | Test | Pass condition |
|---|---|---|
| Rudransh | Exact fixture, transfer boundary, direct service, midnight crossing, no path, all options above threshold | Match section 3 exactly. A delay equal to slack permits boarding. Every recommended leg is reachable. |
| Sandeep | Persistence and event handling | Reload retains selection. Duplicate fog event leaves revision unchanged. Two competing selections against one revision yield one write. |
| Ananya | UI contract and mobile flow | Selected and recommended routes are visibly distinct, units render correctly, and the simulation label survives every state. |
| Saif | Deployed browser test | Create → simulate fog → inspect alternative → accept → reload. Compare visible values against the fixture independently. |
| Saif + Rudransh | Baseline evaluation | Reproduce results from the checked-in scenarios and a documented command. Save inputs and results for the writeup. |

**Benchmark.** Compare against a planner that always chooses the earliest scheduled feasible arrival. Use identical candidate sets and delay outcomes for both policies. Include normal, dense-fog, tight-transfer and no-good-alternative cases. For each, report chosen itinerary, modeled miss risk, expected connection success (1 − risk) and the scheduled arrival tradeoff. For the golden fog fixture, baseline success is 25% and WinterRoute success is 85% under the specified distribution. Report these as synthetic model results. Any claim about actual railway prediction accuracy requires independent observed outcomes.

### 8. Build order and submission

| Date (IST) | Integration checkpoint |
|---|---|
| Thu 17 | Commit the fixture and shared evaluation shape. Render the normal journey from fixture data, run one pure engine test, deploy the health endpoint and draft the demo script. |
| Fri 18 | Complete the saved-journey flow against AWS. Return both candidate routes and exact normal/fog values. Saif verifies from a clean browser. |
| Sat 19 | Integrate automatic re-evaluation, accept/reload, stale writes and edge cases. Run the benchmark and record the first full take. Cut optional alerts and live integrations before cutting test or recording time. |
| Sun 20 | Fix release blockers, verify public links in a signed-out browser and submit. Team target 22:00 IST, ahead of the organizer’s Sunday midnight deadline. |

Saif owns the public repository, README, writeup and video under three minutes. A 2:40 recording can spend 25 seconds on the student's connection, 35 on the normal timetable, 50 on the fog update and decision, 30 on the Lambda and DynamoDB evidence, and 20 on the benchmark and simulation limits. README must include local startup, fixture provenance, deployment and cleanup steps, test command, team credits and the measured comparison. [Winter Hacks event brief](https://www.wemakedevs.org/aws/winter)

### 9. Paste this into the coding agent-

> Read WinterRoute_Design.md and inspect the repository. Implement the section 3 fixture and the smallest end-to-end evaluation first. Keep the engine pure, export examples for the frontend, and make the exact 5%, 75% and 15% checks pass. Then wire saved journeys, replayable disruptions and explicit alternative selection through the AWS API. Work in the paths owned by the assigned teammate and coordinate shared schema changes. Report commands run, observed test results and any remaining deployment dependencies. Use only labeled simulated data for the demo.

Suggested boundaries: Rudransh owns engine/ and its unit tests, Sandeep owns api/ and infra/, Ananya owns web/, and Saif owns e2e/, demo/ and README.md. Maintain the versioned fixture and API examples under contracts/ for all four.
