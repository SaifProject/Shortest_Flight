#include "FlightGraph.h"

#include <iostream>
#include <fstream>
#include <sstream>
#include <cmath>
#include <iomanip>

using namespace std;

const double INF = 1e12;

// Constructor
FlightGraph::FlightGraph() {
    V = 0;
}

// Calculate distance using Haversine Formula
double calculateDistance(double lat1, double lon1,double lat2, double lon2) {

    const double PI = 3.14159265358979323846;
    const double R = 6371.0;

    lat1 = lat1 * PI / 180.0;
    lon1 = lon1 * PI / 180.0;
    lat2 = lat2 * PI / 180.0;
    lon2 = lon2 * PI / 180.0;

    double dLat = lat2 - lat1;
    double dLon = lon2 - lon1;

    double a = sin(dLat / 2) * sin(dLat / 2) + cos(lat1) * cos(lat2) * sin(dLon / 2) * sin(dLon / 2);

    double c = 2 * atan2(sqrt(a), sqrt(1 - a));
    double dis = R*c;
    return dis;
}

// Load airport information from CSV
void FlightGraph::loadAirports(string filename) {

    ifstream file(filename);

    if (!file.is_open()) {
        cout << "Error: Cannot open CSV file!\n";
        return;
    }

    string line;

    // Skip header
    getline(file, line);

    while (getline(file, line)) {

        stringstream ss(line);

        Airport a;
        string lat, lon;

        getline(ss, a.code, ',');
        getline(ss, a.name, ',');
        getline(ss, lat, ',');
        getline(ss, lon, ',');

        if (a.code.empty() || lat.empty() || lon.empty()) {
            continue;
        }
// COnvert to doubbLe
// catch (...)  কোনো exception হলে সেটি ধরে।
// continue  ভুল data বাদ দিয়ে পরের Airport-এ যায়।
        try {// try do Conversion
            a.latitude = stod(lat);
            a.longitude = stod(lon);
        }
        catch (...) {
            // catch (...)  কোনো exception হলে সেটি ধরে।
           // continue  ভুল data বাদ দিয়ে পরের Airport-এ যায়।
            continue;
        }

        airports.push_back(a);
    }

    file.close();

    V = airports.size();

    // Initialize matrices
    dist.assign(V, vector<double>(V, INF));

    nextAirport.assign(V, vector<int>(V, -1));

    for (int i = 0; i < V; i++) {

        dist[i][i] = 0;
        nextAirport[i][i] = i;
    }

    // Create flight connections
    // are connected in both directions.

    for (int i = 0; i < V; i++) {
        for (int j = 0; j < V; j++) {
            if (i != j) {
                double d;
                d = calculateDistance( airports[i].latitude,airports[i].longitude,
                                      airports[j].latitude,airports[j].longitude);
                if (d <= 300.0) {
                    addFlight(i, j, d);
                }
            }
        }
    }

    cout << "\nAirport data loaded successfully!\n";
    cout << "Total Airports: " << V << endl;
}

// Add a flight connection
void FlightGraph::addFlight(int source, int destination, double distance) {

    dist[source][destination] = distance;
    nextAirport[source][destination] = destination;
}

// Floyd-Warshall Algorithm
void FlightGraph::floydWarshall() {
    for (int k = 0; k < V; k++) {
        for (int i = 0; i < V; i++) {   
            for (int j = 0; j < V; j++) {
                if (dist[i][k] != INF && dist[k][j] != INF) {
                    double newDistance = dist[i][k] + dist[k][j];
                    if (newDistance < dist[i][j]) {
                        dist[i][j] = newDistance;
                        nextAirport[i][j] = nextAirport[i][k];
                    }
                }
            }
        }
    }

    cout << "\nShortest paths calculated successfully!\n";
}

// Find airport using code
int FlightGraph::findAirport(string code) {

    for (int i = 0; i < V; i++) {

        if (airports[i].code == code) {
            return i;
        }
    }

    return -1;
}

// Display airports
void FlightGraph::showAirports() {

    cout << "\n========== AIRPORT LIST ==========\n";

    for (int i = 0; i < V; i++) {
        cout << airports[i].code << " -> "<< airports[i].name<< endl;
    }
}

// Display  distance matrix
void FlightGraph::showDistanceMatrix() {

    cout << "\n========== DISTANCE MATRIX ==========\n";

    cout << setw(10) << " ";

    for (int i = 0; i < V; i++) {
        cout << setw(10) << airports[i].code;
    }

    cout << endl;

    for (int i = 0; i < V; i++) {

        cout << setw(10) << airports[i].code;

        for (int j = 0; j < V; j++) {
                cout << setw(10) << fixed << setprecision(1) << dist[i][j];
          
        }

        cout << endl;
    }
}

// Display shortest route
void FlightGraph::showShortestRoute(string source, string destination) {
int start,end;
     start = findAirport(source);
     end = findAirport(destination);
    if (start == -1 || end == -1) {
        cout << "\nInvalid airport code!\n";
        return;
    }
    // nextAirport[0][5]
    if (nextAirport[start][end] == -1) {

        cout << "\nNo route available!\n";
        return;
    }
    cout << "\n========== SHORTEST ROUTE ==========\n";
    int current = start;
    cout << airports[current].code;
    while (current != end) {
        current = nextAirport[current][end];
        if (current == -1) {
            cout << "\nRoute unavailable!\n";
            return;
        }

        cout << " -> " << airports[current].code;
    }

    cout << "\nTotal Distance: "<< fixed << setprecision(2)<< dist[start][end] << " km\n";
}
