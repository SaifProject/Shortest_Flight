#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include "FlightGraph.h"
#include "http_server.hpp"
#include "json_utils.hpp"

using namespace std;

// Forward declaration to reuse the exact Haversine function compiled in FlightGraph.cpp
double calculateDistance(double lat1, double lon1, double lat2, double lon2);

namespace {

struct EdgeInfo {
    int fromIndex;
    int toIndex;
    string fromCode;
    string toCode;
    double distanceKm;
};

struct ParsedRoute {
    bool invalidAirport = false;
    bool available = false;
    vector<string> codes;
    double totalDistanceKm = 0.0;
};

string trimStr(const string& s) {
    size_t start = s.find_first_not_of(" \t\r\n");
    if (start == string::npos) return "";
    size_t end = s.find_last_not_of(" \t\r\n");
    return s.substr(start, end - start + 1);
}

string toUpperTrim(const string& input) {
    string out;
    out.reserve(input.size());
    for (unsigned char c : input) {
        if (!isspace(c)) {
            out.push_back(static_cast<char>(toupper(c)));
        }
    }
    return out;
}

bool fileExists(const string& path) {
    ifstream f(path);
    return f.good();
}

string resolveDataPath(const string& preferred) {
    if (fileExists(preferred)) return preferred;
    if (fileExists("../" + preferred)) return "../" + preferred;
    return preferred;
}

string resolveFrontendDir(const string& preferred) {
    if (fileExists(preferred + "/index.html")) return preferred;
    if (fileExists("../" + preferred + "/index.html")) return "../" + preferred;
    return preferred;
}

// Captures stdout from the untouched FlightGraph methods safely across threads.
template <typename Fn>
string captureGraphStdout(aerohttp::Mutex& mtx, Fn&& fn) {
    aerohttp::LockGuard lock(mtx);
    ostringstream buffer;
    streambuf* oldBuf = cout.rdbuf(buffer.rdbuf());
    try {
        fn();
    } catch (...) {
        cout.rdbuf(oldBuf);
        throw;
    }
    cout.rdbuf(oldBuf);
    return buffer.str();
}

map<string, Airport> loadCsvMetadata(const string& csvPath) {
    map<string, Airport> coords;
    ifstream file(csvPath);
    if (!file.is_open()) return coords;

    string line;
    getline(file, line); // skip header
    while (getline(file, line)) {
        stringstream ss(line);
        Airport a;
        string lat, lon;
        getline(ss, a.code, ',');
        getline(ss, a.name, ',');
        getline(ss, lat, ',');
        getline(ss, lon, ',');
        a.code = trimStr(a.code);
        a.name = trimStr(a.name);
        lat = trimStr(lat);
        lon = trimStr(lon);
        if (a.code.empty() || lat.empty() || lon.empty()) continue;
        try {
            a.latitude = stod(lat);
            a.longitude = stod(lon);
            coords[a.code] = a;
        } catch (...) {
            continue;
        }
    }
    return coords;
}

vector<Airport> extractAirports(FlightGraph& graph, aerohttp::Mutex& mtx, const map<string, Airport>& coords) {
    string raw = captureGraphStdout(mtx, [&]() { graph.showAirports(); });
    vector<Airport> result;
    istringstream iss(raw);
    string line;
    while (getline(iss, line)) {
        size_t arrowPos = line.find(" -> ");
        if (arrowPos == string::npos) continue;
        string code = trimStr(line.substr(0, arrowPos));
        string name = trimStr(line.substr(arrowPos + 4));
        Airport a;
        a.code = code;
        a.name = name;
        auto it = coords.find(code);
        if (it != coords.end()) {
            a.latitude = it->second.latitude;
            a.longitude = it->second.longitude;
        } else {
            a.latitude = 0.0;
            a.longitude = 0.0;
        }
        result.push_back(a);
    }
    return result;
}

vector<vector<double>> extractDistanceMatrix(FlightGraph& graph, aerohttp::Mutex& mtx, size_t count) {
    string raw = captureGraphStdout(mtx, [&]() { graph.showDistanceMatrix(); });
    vector<vector<double>> matrix;
    istringstream iss(raw);
    string line;
    bool headerSeen = false;

    while (getline(iss, line)) {
        string trimmed = trimStr(line);
        if (trimmed.empty() || trimmed.find("DISTANCE MATRIX") != string::npos) continue;

        istringstream rowStream(trimmed);
        vector<string> tokens;
        string tok;
        while (rowStream >> tok) {
            tokens.push_back(tok);
        }

        if (!headerSeen) {
            headerSeen = true;
            continue;
        }

        if (tokens.size() >= count + 1) {
            vector<double> row;
            for (size_t j = 1; j <= count; ++j) {
                try {
                    row.push_back(stod(tokens[j]));
                } catch (...) {
                    row.push_back(1e12);
                }
            }
            matrix.push_back(row);
        }
    }
    return matrix;
}

ParsedRoute queryShortestRoute(FlightGraph& graph, aerohttp::Mutex& mtx, const string& fromCode, const string& toCode) {
    string raw = captureGraphStdout(mtx, [&]() { graph.showShortestRoute(fromCode, toCode); });
    ParsedRoute parsed;

    if (raw.find("Invalid airport code!") != string::npos) {
        parsed.invalidAirport = true;
        return parsed;
    }

    if (raw.find("No route available!") != string::npos || raw.find("Route unavailable!") != string::npos) {
        parsed.available = false;
        return parsed;
    }

    istringstream iss(raw);
    string line;
    while (getline(iss, line)) {
        string t = trimStr(line);
        if (t.empty() || t.find("SHORTEST ROUTE") != string::npos) continue;

        if (t.rfind("Total Distance:", 0) == 0) {
            string numPart = trimStr(t.substr(string("Total Distance:").size()));
            size_t kmPos = numPart.find("km");
            if (kmPos != string::npos) {
                numPart = trimStr(numPart.substr(0, kmPos));
            }
            try {
                parsed.totalDistanceKm = stod(numPart);
            } catch (...) {
                parsed.totalDistanceKm = 0.0;
            }
        } else {
            size_t pos = 0;
            while (pos < t.size()) {
                size_t nextArrow = t.find(" -> ", pos);
                if (nextArrow == string::npos) {
                    string c = trimStr(t.substr(pos));
                    if (!c.empty()) parsed.codes.push_back(c);
                    break;
                } else {
                    string c = trimStr(t.substr(pos, nextArrow - pos));
                    if (!c.empty()) parsed.codes.push_back(c);
                    pos = nextArrow + 4;
                }
            }
        }
    }

    parsed.available = !parsed.codes.empty();
    return parsed;
}

string resolveCode(FlightGraph& graph, const string& rawCode) {
    if (rawCode.empty()) return "";
    if (graph.findAirport(rawCode) != -1) return rawCode;
    string upper = toUpperTrim(rawCode);
    if (graph.findAirport(upper) != -1) return upper;
    return upper;
}

} // namespace

int main(int argc, char* argv[]) {
    int port = 8080;
    if (const char* envPort = getenv("AEROROUTE_PORT")) {
        int parsed = atoi(envPort);
        if (parsed > 0 && parsed < 65536) {
            port = parsed;
        }
    }
    if (argc >= 2) {
        int parsed = atoi(argv[1]);
        if (parsed > 0 && parsed < 65536) {
            port = parsed;
        }
    }

    string csvPath = resolveDataPath(argc >= 3 ? argv[2] : "data/airports.csv");
    string frontendDir = resolveFrontendDir(argc >= 4 ? argv[3] : "route_visualizer");

    FlightGraph graph;
    graph.loadAirports(csvPath);
    graph.floydWarshall();

    aerohttp::Mutex graphMutex;
    map<string, Airport> coordsByCode = loadCsvMetadata(csvPath);
    vector<Airport> airports = extractAirports(graph, graphMutex, coordsByCode);
    vector<vector<double>> matrix = extractDistanceMatrix(graph, graphMutex, airports.size());

    // Identify direct flight edges directly from the unmodified FlightGraph's shortest-route output
    vector<EdgeInfo> directEdges;
    for (size_t i = 0; i < airports.size(); ++i) {
        for (size_t j = 0; j < airports.size(); ++j) {
            if (i == j) continue;
            ParsedRoute pr = queryShortestRoute(graph, graphMutex, airports[i].code, airports[j].code);
            if (pr.available && pr.codes.size() == 2 &&
                pr.codes[0] == airports[i].code && pr.codes[1] == airports[j].code) {
                double legDist = calculateDistance(
                    airports[i].latitude, airports[i].longitude,
                    airports[j].latitude, airports[j].longitude
                );
                directEdges.push_back({
                    static_cast<int>(i),
                    static_cast<int>(j),
                    airports[i].code,
                    airports[j].code,
                    legDist
                });
            }
        }
    }

    aerohttp::Server svr;
    svr.set_mount_point("/", frontendDir);

    // GET /api/health
    svr.Get("/api/health", [&airports, &directEdges, &csvPath](const aerohttp::Request&, aerohttp::Response& res) {
        ostringstream oss;
        oss << "{"
            << "\"status\":\"ok\","
            << "\"service\":\"AeroRoute C++ Backend\","
            << "\"dataSource\":" << aerojson::quote(csvPath) << ","
            << "\"airportsLoaded\":" << airports.size() << ","
            << "\"directEdgesLoaded\":" << directEdges.size()
            << "}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/airports
    svr.Get("/api/airports", [&airports](const aerohttp::Request&, aerohttp::Response& res) {
        ostringstream oss;
        oss << "{\"count\":" << airports.size() << ",\"airports\":[";
        for (size_t i = 0; i < airports.size(); ++i) {
            if (i > 0) oss << ",";
            oss << aerojson::airportToJson(airports[i]);
        }
        oss << "]}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/stats
    svr.Get("/api/stats", [&airports, &directEdges](const aerohttp::Request&, aerohttp::Response& res) {
        set<pair<int, int>> uniquePairs;
        for (const auto& edge : directEdges) {
            int a = min(edge.fromIndex, edge.toIndex);
            int b = max(edge.fromIndex, edge.toIndex);
            if (a != b) uniquePairs.insert({a, b});
        }
        ostringstream oss;
        oss << "{"
            << "\"totalAirports\":" << airports.size() << ","
            << "\"totalDirectRoutes\":" << directEdges.size() << ","
            << "\"bidirectionalCorridors\":" << uniquePairs.size() << ","
            << "\"algorithm\":\"Floyd-Warshall\","
            << "\"distanceFormula\":\"Haversine\""
            << "}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/distance?from=CODE&to=CODE
    svr.Get("/api/distance", [&graph, &airports](const aerohttp::Request& req, aerohttp::Response& res) {
        string rawFrom = req.get_param_value("from");
        string rawTo = req.get_param_value("to");

        if (rawFrom.empty() || rawTo.empty()) {
            res.status = 400;
            res.set_content(
                aerojson::errorJson("Both 'from' and 'to' airport codes are required.", "MISSING_PARAMETERS"),
                "application/json; charset=utf-8"
            );
            return;
        }

        string fromCode = resolveCode(graph, rawFrom);
        string toCode = resolveCode(graph, rawTo);

        int fromIdx = graph.findAirport(fromCode);
        if (fromIdx == -1) {
            res.status = 404;
            res.set_content(
                aerojson::errorJson("Unknown source airport code: " + fromCode, "UNKNOWN_AIRPORT"),
                "application/json; charset=utf-8"
            );
            return;
        }

        int toIdx = graph.findAirport(toCode);
        if (toIdx == -1) {
            res.status = 404;
            res.set_content(
                aerojson::errorJson("Unknown destination airport code: " + toCode, "UNKNOWN_AIRPORT"),
                "application/json; charset=utf-8"
            );
            return;
        }

        double distKm = (fromIdx == toIdx) ? 0.0 : calculateDistance(
            airports[fromIdx].latitude, airports[fromIdx].longitude,
            airports[toIdx].latitude, airports[toIdx].longitude
        );
        bool same = (fromIdx == toIdx);

        ostringstream oss;
        oss << "{"
            << "\"from\":" << aerojson::airportToJson(airports[fromIdx]) << ","
            << "\"to\":" << aerojson::airportToJson(airports[toIdx]) << ","
            << "\"distanceKm\":" << aerojson::formatDouble(distKm, 2) << ","
            << "\"unit\":\"km\","
            << "\"sameAirport\":" << (same ? "true" : "false") << ","
            << "\"method\":\"Haversine\""
            << "}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/shortest-route?from=CODE&to=CODE
    svr.Get("/api/shortest-route", [&graph, &graphMutex, &airports, &coordsByCode](const aerohttp::Request& req, aerohttp::Response& res) {
        string rawFrom = req.get_param_value("from");
        string rawTo = req.get_param_value("to");

        if (rawFrom.empty() || rawTo.empty()) {
            res.status = 400;
            res.set_content(
                aerojson::errorJson("Both 'from' and 'to' airport codes are required.", "MISSING_PARAMETERS"),
                "application/json; charset=utf-8"
            );
            return;
        }

        string fromCode = resolveCode(graph, rawFrom);
        string toCode = resolveCode(graph, rawTo);

        int fromIdx = graph.findAirport(fromCode);
        if (fromIdx == -1) {
            res.status = 404;
            res.set_content(
                aerojson::errorJson("Unknown source airport code: " + fromCode, "UNKNOWN_AIRPORT"),
                "application/json; charset=utf-8"
            );
            return;
        }

        int toIdx = graph.findAirport(toCode);
        if (toIdx == -1) {
            res.status = 404;
            res.set_content(
                aerojson::errorJson("Unknown destination airport code: " + toCode, "UNKNOWN_AIRPORT"),
                "application/json; charset=utf-8"
            );
            return;
        }

        ParsedRoute route = queryShortestRoute(graph, graphMutex, fromCode, toCode);
        const Airport& fromAirport = airports[fromIdx];
        const Airport& toAirport = airports[toIdx];

        if (!route.available) {
            ostringstream oss;
            oss << "{"
                << "\"available\":false,"
                << "\"sameAirport\":false,"
                << "\"from\":" << aerojson::airportToJson(fromAirport) << ","
                << "\"to\":" << aerojson::airportToJson(toAirport) << ","
                << "\"path\":[],"
                << "\"segments\":[],"
                << "\"stops\":0,"
                << "\"totalDistanceKm\":null,"
                << "\"unit\":\"km\","
                << "\"message\":" << aerojson::quote("No route available between " + fromCode + " and " + toCode + ".")
                << "}";
            res.status = 200;
            res.set_content(oss.str(), "application/json; charset=utf-8");
            return;
        }

        vector<Airport> pathAirports;
        for (const string& code : route.codes) {
            auto it = coordsByCode.find(code);
            if (it != coordsByCode.end()) {
                pathAirports.push_back(it->second);
            } else {
                int idx = graph.findAirport(code);
                if (idx != -1 && static_cast<size_t>(idx) < airports.size()) {
                    pathAirports.push_back(airports[idx]);
                } else {
                    pathAirports.push_back({code, code, 0.0, 0.0});
                }
            }
        }

        bool same = (fromCode == toCode);
        size_t stops = (pathAirports.size() > 2) ? (pathAirports.size() - 2) : 0;

        ostringstream oss;
        oss << "{"
            << "\"available\":true,"
            << "\"sameAirport\":" << (same ? "true" : "false") << ","
            << "\"from\":" << aerojson::airportToJson(fromAirport) << ","
            << "\"to\":" << aerojson::airportToJson(toAirport) << ","
            << "\"path\":[";
        for (size_t i = 0; i < pathAirports.size(); ++i) {
            if (i > 0) oss << ",";
            oss << aerojson::airportToJson(pathAirports[i]);
        }
        oss << "],\"segments\":[";
        for (size_t i = 0; i + 1 < pathAirports.size(); ++i) {
            if (i > 0) oss << ",";
            double legDist = calculateDistance(
                pathAirports[i].latitude, pathAirports[i].longitude,
                pathAirports[i + 1].latitude, pathAirports[i + 1].longitude
            );
            oss << "{"
                << "\"from\":" << aerojson::quote(pathAirports[i].code) << ","
                << "\"to\":" << aerojson::quote(pathAirports[i + 1].code) << ","
                << "\"distanceKm\":" << aerojson::formatDouble(legDist, 2)
                << "}";
        }
        oss << "],"
            << "\"stops\":" << stops << ","
            << "\"totalDistanceKm\":" << aerojson::formatDouble(route.totalDistanceKm, 2) << ","
            << "\"unit\":\"km\","
            << "\"algorithm\":\"Floyd-Warshall\""
            << "}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/distance-matrix
    svr.Get("/api/distance-matrix", [&airports, &matrix](const aerohttp::Request&, aerohttp::Response& res) {
        const double infThreshold = 1e11;

        ostringstream oss;
        oss << "{"
            << "\"unit\":\"km\","
            << "\"labels\":[";
        for (size_t i = 0; i < airports.size(); ++i) {
            if (i > 0) oss << ",";
            oss << aerojson::quote(airports[i].code);
        }
        oss << "],\"airports\":[";
        for (size_t i = 0; i < airports.size(); ++i) {
            if (i > 0) oss << ",";
            oss << aerojson::airportToJson(airports[i]);
        }
        oss << "],\"matrix\":[";
        for (size_t i = 0; i < matrix.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "[";
            for (size_t j = 0; j < matrix[i].size(); ++j) {
                if (j > 0) oss << ",";
                if (matrix[i][j] >= infThreshold) {
                    oss << "null";
                } else {
                    oss << aerojson::formatDouble(matrix[i][j], 1);
                }
            }
            oss << "]";
        }
        oss << "]}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    // GET /api/graph
    svr.Get("/api/graph", [&airports, &directEdges](const aerohttp::Request&, aerohttp::Response& res) {
        ostringstream oss;
        oss << "{\"nodes\":[";
        for (size_t i = 0; i < airports.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{"
                << "\"index\":" << i << ","
                << "\"code\":" << aerojson::quote(airports[i].code) << ","
                << "\"name\":" << aerojson::quote(airports[i].name) << ","
                << "\"latitude\":" << aerojson::formatDouble(airports[i].latitude, 4) << ","
                << "\"longitude\":" << aerojson::formatDouble(airports[i].longitude, 4)
                << "}";
        }
        oss << "],\"edges\":[";
        for (size_t i = 0; i < directEdges.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{"
                << "\"from\":" << aerojson::quote(directEdges[i].fromCode) << ","
                << "\"to\":" << aerojson::quote(directEdges[i].toCode) << ","
                << "\"fromIndex\":" << directEdges[i].fromIndex << ","
                << "\"toIndex\":" << directEdges[i].toIndex << ","
                << "\"distanceKm\":" << aerojson::formatDouble(directEdges[i].distanceKm, 2)
                << "}";
        }
        oss << "]}";
        res.status = 200;
        res.set_content(oss.str(), "application/json; charset=utf-8");
    });

    cout << "\n========================================\n";
    cout << "  AeroRoute C++ Web Server Running\n";
    cout << "  URL: http://localhost:" << port << "\n";
    cout << "  Airports Loaded: " << airports.size() << "\n";
    cout << "  Direct Edges:    " << directEdges.size() << "\n";
    cout << "========================================\n";

    if (!svr.listen("0.0.0.0", port)) {
        cerr << "Server failed to start on port " << port << ".\n";
        return 1;
    }

    return 0;
}
