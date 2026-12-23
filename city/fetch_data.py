#!/usr/bin/env python3
"""Fetch a GitHub user's contribution calendars for Commit City.

Writes JSON with the last 12 months plus one calendar per contribution year:
  {"login": ..., "generated": ..., "calendars": [{"key": "last", "label": ..., "totalContributions": ..., "weeks": [...]}, ...]}

Usage: GH_TOKEN=... python3 city/fetch_data.py <login> <out.json>
"""
import datetime as dt
import json
import os
import sys
import urllib.request

API = "https://api.github.com/graphql"
CAL = "contributionCalendar { totalContributions weeks { contributionDays { date contributionCount weekday } } }"


def query(q, variables):
    body = json.dumps({"query": q, "variables": variables}).encode()
    req = urllib.request.Request(API, body, {
        "Authorization": "bearer " + os.environ["GH_TOKEN"],
        "Content-Type": "application/json",
        "User-Agent": "commit-city",
    })
    with urllib.request.urlopen(req, timeout=60) as r:
        res = json.load(r)
    if res.get("errors"):
        raise SystemExit("GraphQL error: " + json.dumps(res["errors"]))
    return res["data"]["user"]


def calendar(login, start=None, end=None):
    if start is None:
        q = "query($login:String!){user(login:$login){contributionsCollection{contributionYears " + CAL + "}}}"
        return query(q, {"login": login})["contributionsCollection"]
    q = "query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){" + CAL + "}}}"
    return query(q, {"login": login, "from": start, "to": end})["contributionsCollection"]


def main():
    login, out = sys.argv[1], sys.argv[2]
    now = dt.datetime.now(dt.timezone.utc)
    last = calendar(login)
    calendars = [{"key": "last", "label": "Last 12 months", **last["contributionCalendar"]}]
    for year in sorted(last["contributionYears"], reverse=True):
        end = min(dt.datetime(year, 12, 31, 23, 59, 59, tzinfo=dt.timezone.utc), now)
        cal = calendar(login, f"{year}-01-01T00:00:00Z", end.strftime("%Y-%m-%dT%H:%M:%SZ"))["contributionCalendar"]
        calendars.append({"key": str(year), "label": str(year), **cal})
    data = {"login": login, "generated": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "calendars": calendars}
    with open(out, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    for c in calendars:
        print(f'{c["label"]}: {c["totalContributions"]} contributions, {len(c["weeks"])} weeks')


if __name__ == "__main__":
    main()
