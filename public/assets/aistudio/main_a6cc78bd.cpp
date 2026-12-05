
#include <iostream>
#include "FlightGraph.h"

using namespace std;

int main() {

    FlightGraph graph;

    int choice;

    // Load CSV dataset
    graph.loadAirports("data/airports.csv");

    // Calculate all shortest paths
    graph.floydWarshall();

    while (true) {

        cout << "\n================================\n";
        cout << "     ADVANCED FLIGHT ROUTING\n";
        cout << "================================\n";

        cout << "1. Show All Airports\n";
        cout << "2. Find Shortest Flight Route\n";
        cout << "3. Show All-Pairs Distance Matrix\n";
        cout << "4. Exit\n";

        cout << "\nEnter your choice: ";
        cin >> choice;

        if (choice == 1) {

            graph.showAirports();
        }

        else if (choice == 2) {

            string source, destination;

            cout << "Enter Source Airport Code: ";
            cin >> source;

            cout << "Enter Destination Airport Code: ";
            cin >> destination;

            graph.showShortestRoute(source, destination);
        }

        else if (choice == 3) {

            graph.showDistanceMatrix();
        }

        else if (choice == 4) {

            cout << "\nThank you for using our system!\n";
            break;
        }

        else {

            cout << "\nInvalid choice! Try again.\n";
        }
    }

    return 0;
}
