
#ifndef FLIGHTGRAPH_H
#define FLIGHTGRAPH_H

#include "Airport.h"
#include <vector>
#include <string>

using namespace std;

class FlightGraph {

private:
    int V;
// list of airportt.
    vector<Airport> airports; 

    vector<vector<double>> dist;

    vector<vector<int>> nextAirport;

public:
    FlightGraph();

    void loadAirports(string filename);

    void addFlight(int source, int destination,double distance);

    void floydWarshall();

    int findAirport(string code); 

    void showAirports();

    void showDistanceMatrix();

    void showShortestRoute(string source,string destination);
};

#endif
