from fastapi import FastAPI, HTTPException
import os
import re
from dotenv import load_dotenv
import requests
import uvicorn
from datetime import datetime, timedelta

load_dotenv()
API_KEY = os.getenv("API_KEY")
app = FastAPI()

from fastapi.middleware.cors import CORSMiddleware

# Allow the frontend (Vite dev server + any deployed origin set via env) to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

url = "https://api.railradar.in/v1/"

headers = {"Authorization": f"Bearer {API_KEY}"}

def fetch_station_live_data(station_code):
    try:
        response = requests.get(
            url + f"stations/{station_code}/live",
            headers=headers,
            timeout=10,
        )
        response.raise_for_status()
    except requests.HTTPError as exc:
        status_code = exc.response.status_code if exc.response is not None else "unknown"
        raise HTTPException(
            status_code=502,
            detail=f"RailRadar API returned HTTP {status_code}",
        ) from exc
    except requests.RequestException as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to reach RailRadar API",
        ) from exc

    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="RailRadar API returned invalid JSON",
        ) from exc
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict) or not isinstance(data.get("station"), dict) or not isinstance(data.get("trains"), list):
        raise HTTPException(502, "RailRadar did not return station data. Please try again.")
    return payload


@app.get("/stations/{station_code}/live")
def station_trains(station_code: str):
    code = station_code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{2,10}", code):
        raise HTTPException(422, "Enter a valid station code, such as INDB.")
    payload = fetch_station_live_data(code)
    data = payload["data"]
    return {
        "station": data["station"],
        "trains": data["trains"],
        "window": data.get("window"),
        "updated_at": payload.get("meta", {}).get("timestamp"),
    }


def get_train_and_station(train_1, train_2, trains_info):
    train_1_check = False
    train_2_check = False
    train1_info, train2_info = None, None
    for train in trains_info:
        if train_1_check and train_2_check:
            break 
        if train["train"]["number"] == str(train_1):
            train_1_check = True
            train1_info = train
        elif train["train"]["number"] == str(train_2):
            train_2_check = True
            train2_info = train
    return train1_info, train2_info

def check_train_and_station(train_1, train_2, trains_info):
    train1_info, train2_info = get_train_and_station(train_1, train_2, trains_info)
    if not train1_info:
        return "error: train 1 not found", ""
    if not train2_info:
        return "error: train 2 not found", ""
    
    exp_arr_time = train1_info["live"].get("expectedArrivalTime")
    exp_dep_time = train2_info["live"].get("expectedDepartureTime")
    if not exp_arr_time:
        return "error: train 1 does not arrive at this station", ""
    if not exp_dep_time:
        return "error: train 2 does not depart from this station", ""
    delay_min1 = train1_info["live"].get("delayMinutes", 0)
    delay_min2 = train2_info["live"].get("delayMinutes", 0)

    arr_time = datetime.fromisoformat(exp_arr_time) - timedelta(minutes=delay_min1)
    dep_time = datetime.fromisoformat(exp_dep_time) - timedelta(minutes=delay_min2)
    if arr_time >= dep_time:
        return "error: arrival time is after departure time",""
    return train1_info, train2_info

# dummy route function for my use
@app.get("/")
async def get_live_station(station_code):
    # response = requests.get(url + f"stations/{station_code}/live", headers=headers)
    # json_response = response.json()
    json_response = {'success': True, 'data': {'station': {'code': 'INDB', 'name': 'Indore Jn', 'city': 'Indore', 'elevation_m': 550, 'lat': 22.717285, 'lng': 75.867913}, 'window': {'from': '10:22', 'to': '16:22', 'hoursBack': 2, 'hoursAhead': 4}, 'trains': [{'train': {'number': '12919', 'name': 'Malwa SF Express', 'type': 'Superfast Express', 'source': 'DADN', 'destination': 'SVDK', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 7, 'arrival': '12:05', 'departure': '12:15', 'day': 1, 'departureDay': 1, 'distance': 21.1, 'isHalt': True, 'platform': '4'}, 'live': {'type': 'at-station', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T12:14:00+05:30', 'expectedDepartureTime': '2026-12-18T12:24:00+05:30', 'delayMinutes': 9}}, {'train': {'number': '19344', 'name': 'Penchvalley Express', 'type': 'Mail/Express', 'source': 'NIR', 'destination': 'INDB', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 96, 'arrival': '12:45', 'departure': None, 'day': 2, 'departureDay': 2, 'distance': 693.2, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-17', 'expectedArrivalTime': '2026-12-18T12:31:00+05:30', 'delayMinutes': -14}}, {'train': {'number': '79314', 'name': 'Ratlam - Dr. Ambedkar Nagar DEMU', 'type': 'DEMU', 'source': 'RTM', 'destination': 'DADN', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 17, 'arrival': '12:40', 'departure': '12:50', 'day': 1, 'departureDay': 1, 'distance': 122.5, 'isHalt': True, 'platform': '4'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T12:53:00+05:30', 'expectedDepartureTime': '2026-12-18T13:03:00+05:30', 'delayMinutes': 13}}, {'train': {'number': '19343', 'name': 'Penchvalley Express', 'type': 'Mail/Express', 'source': 'INDB', 'destination': 'NIR', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 1, 'arrival': None, 'departure': '13:15', 'day': 1, 'departureDay': 1, 'distance': 0, 'isHalt': True, 'platform': '5'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedDepartureTime': '2026-12-18T13:15:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '12920', 'name': 'Malwa SF Express', 'type': 'Superfast Express', 'source': 'SVDK', 'destination': 'DADN', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 234, 'arrival': '13:35', 'departure': '13:45', 'day': 2, 'departureDay': 2, 'distance': 1618.4, 'isHalt': True, 'platform': '4'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-17', 'expectedArrivalTime': '2026-12-18T13:51:00+05:30', 'expectedDepartureTime': '2026-12-18T14:01:00+05:30', 'delayMinutes': 16}}, {'train': {'number': '09079', 'name': 'Indore Special Fare AC SF Special', 'type': 'Train on Demand', 'source': 'MMCT', 'destination': 'INDB', 'runDays': ['tue', 'thu', 'sun']}, 'stop': {'sequence': 147, 'arrival': '13:00', 'departure': None, 'day': 2, 'departureDay': 2, 'distance': 830.6, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-17', 'expectedArrivalTime': '2026-12-18T14:10:00+05:30', 'delayMinutes': 70}}, {'train': {'number': '22983', 'name': 'Indore Intercity SF Express', 'type': 'Superfast Express', 'source': 'KOTA', 'destination': 'INDB', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 51, 'arrival': '14:15', 'departure': None, 'day': 1, 'departureDay': 1, 'distance': 433, 'isHalt': True, 'platform': '6'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T14:27:00+05:30', 'delayMinutes': 12}}, {'train': {'number': '79313', 'name': 'Dr. Ambedkar Nagar - Ratlam DEMU', 'type': 'DEMU', 'source': 'DADN', 'destination': 'RTM', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 7, 'arrival': '15:00', 'departure': '15:05', 'day': 1, 'departureDay': 1, 'distance': 21.1, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T15:00:00+05:30', 'expectedDepartureTime': '2026-12-18T15:05:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '79306', 'name': 'Ratlam - Dr. Ambedkar Nagar DEMU', 'type': 'DEMU', 'source': 'RTM', 'destination': 'DADN', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 17, 'arrival': '15:30', 'departure': '15:35', 'day': 1, 'departureDay': 1, 'distance': 122.5, 'isHalt': True, 'platform': '2'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T15:30:00+05:30', 'expectedDepartureTime': '2026-12-18T15:35:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '22984', 'name': 'Kota InterCity SF Express', 'type': 'Superfast Express', 'source': 'INDB', 'destination': 'KOTA', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 1, 'arrival': None, 'departure': '15:35', 'day': 1, 'departureDay': 1, 'distance': 0, 'isHalt': True, 'platform': '5'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedDepartureTime': '2026-12-18T15:35:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '20155', 'name': 'New Delhi SF Express', 'type': 'Superfast Express', 'source': 'DADN', 'destination': 'NDLS', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 7, 'arrival': '15:50', 'departure': '16:00', 'day': 1, 'departureDay': 1, 'distance': 21.1, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedArrivalTime': '2026-12-18T15:50:00+05:30', 'expectedDepartureTime': '2026-12-18T16:00:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '18233', 'name': 'Narmada Express', 'type': 'Mail/Express', 'source': 'INDB', 'destination': 'BSP', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 1, 'arrival': None, 'departure': '16:10', 'day': 1, 'departureDay': 1, 'distance': 0, 'isHalt': True, 'platform': '6'}, 'live': {'type': 'not-started', 'startDate': '2026-12-18', 'expectedDepartureTime': '2026-12-18T16:10:00+05:30', 'delayMinutes': 0}}, {'train': {'number': '11703', 'name': 'Dr. Ambedkar Nagar Express', 'type': 'Mail/Express', 'source': 'REWA', 'destination': 'DADN', 'runDays': ['tue', 'thu', 'sun']}, 'stop': {'sequence': 104, 'arrival': '14:15', 'departure': '14:25', 'day': 2, 'departureDay': 2, 'distance': 809.7, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'upcoming', 'startDate': '2026-12-17', 'expectedArrivalTime': '2026-12-18T16:35:00+05:30', 'expectedDepartureTime': '2026-12-18T16:45:00+05:30', 'delayMinutes': 140}}, {'train': {'number': '20156', 'name': 'Dr. Ambedkar Nagar SF Express', 'type': 'Superfast Express', 'source': 'NDLS', 'destination': 'DADN', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 115, 'arrival': '12:00', 'departure': '12:10', 'day': 2, 'departureDay': 2, 'distance': 826.1, 'isHalt': True, 'platform': '2'}, 'live': {'type': 'departed', 'startDate': '2026-12-17', 'departedAt': '2026-12-18T12:16:00+05:30', 'expectedArrivalTime': '2026-12-18T12:05:00+05:30', 'expectedDepartureTime': '2026-12-18T12:15:00+05:30', 'delayMinutes': 6}}, {'train': {'number': '14115', 'name': 'Prayagraj Express', 'type': 'Mail/Express', 'source': 'DADN', 'destination': 'PRYJ', 'runDays': ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']}, 'stop': {'sequence': 7, 'arrival': '11:50', 'departure': '12:00', 'day': 1, 'departureDay': 1, 'distance': 21.1, 'isHalt': True, 'platform': '1'}, 'live': {'type': 'departed', 'startDate': '2026-12-18', 'departedAt': '2026-12-18T12:14:00+05:30', 'expectedArrivalTime': '2026-12-18T12:04:00+05:30', 'expectedDepartureTime': '2026-12-18T12:14:00+05:30', 'delayMinutes': 14}}], 'count': 15}, 'meta': {'timestamp': '2026-12-18T12:22:25+05:30', 'traceId': 'a546b90b-c745-42b5-95a2-12b113a15e82', 'source': 'hybrid', 'executionTime': 26}}
    trains = json_response["data"]["trains"]
    return trains

# This to be used when the user enters his trip 1st time
@app.get("/add")
async def add_trip(station_code, train_1, train_2):
    if train_1 == train_2:
        return {"error":"entered same train numbers"}
    json_response = fetch_station_live_data(station_code)
    station_info = json_response["data"]["station"]
    trains_info = json_response["data"]["trains"]
    check = check_train_and_station(train_1, train_2, trains_info)
    if "error" in check[0]:
        return {"error":check[0]}
    train1_info, train2_info = check
    return {"station": station_info, "trains": [train1_info, train2_info]}

# This to be used to keep updating user's trip information
@app.get("/trainandstation")
async def station_and_train_data(station_code, train_1, train_2):
    if train_1 == train_2:
            return {"error":"entered same train numbers"}
    json_response = fetch_station_live_data(station_code)
    station_info = json_response["data"]["station"]
    trains_info = json_response["data"]["trains"]
    train1_info, train2_info = get_train_and_station(train_1, train_2, trains_info)
    return {"station": station_info, "trains": [train1_info, train2_info]}

@app.get("/calculaterisk")
async def calculaterisk(arrival_text: str, departure_text: str, from_platform: int, to_platform: int):
    arrival = datetime.fromisoformat(arrival_text)
    departure = datetime.fromisoformat(departure_text)
    gap_minutes = (departure - arrival).total_seconds() / 60
    pair = tuple(sorted((from_platform, to_platform)))

    direct_pairs = ((2, 3), (4, 5), (6, 7), (8, 9), (10, 11), (12, 13), (14, 15), (16, 17), (18, 19), (20, 21))

    if from_platform == to_platform:
        transfer_time = 3
        route = "same_platform"
    elif pair in direct_pairs:
        transfer_time = 5
        route = "shared_island"
    else:
        route = "stairs"
        transfer_time = 3 + 2 * abs(from_platform - to_platform)

    margin = gap_minutes - transfer_time
    risk_index = round(max(0, min(100, 75 - 5 * margin)))
    if margin < 0:
        risk = "Very high"
    elif margin < 3:
        risk = "High"
    elif margin < 6:
        risk = "Medium"
    elif margin < 10:
        risk = "Low"
    else:
        risk = "Very low"

    return {
        "route": route,
        "time_left_after_transfer_minutes": margin,
        "risk_index": risk_index,
        "risk": risk,
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app)
