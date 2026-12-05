# AeroRoute – C++ Flight Routing System

AeroRoute is a C++17-based flight routing system that finds the shortest routes between airports using the **Haversine Formula** and **Floyd–Warshall Algorithm**.

It provides two modes:
- **Terminal Mode:** Run the original C++ console application.
- **Web GUI Mode:** Explore airports and visualize flight routes through a browser.

The original C++ source files remain unchanged. All web interface and HTTP server files are stored separately in the `route_visualizer/` folder.

## Project Structure

```text
AeroRoute/
├── Airport.h
├── FlightGraph.h
├── FlightGraph.cpp
├── main.cpp
├── data/
│   └── airports.csv
├── route_visualizer/
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   ├── utils.js
│   └── server/
│       ├── http_server.hpp
│       ├── json_utils.hpp
│       └── server.cpp
├── CMakeLists.txt
├── Makefile
├── Dockerfile
└── README.md
```

## Features

- Airport data loaded from a CSV file.
- Distance calculation using the Haversine Formula.
- Shortest route calculation using the Floyd–Warshall Algorithm.
- Airport-to-airport route visualization.
- Terminal and browser-based interfaces.
- C++17 backend.

## 1. Terminal Mode

Run the original C++ console application.

```bash
make terminal
./build/aeroroute_terminal
```

Alternatively, compile manually:

```bash
mkdir -p build
g++ -std=c++17 -O2 -I. main.cpp FlightGraph.cpp -o build/aeroroute_terminal
./build/aeroroute_terminal
```

## 2. Web GUI Mode

Start the C++ web server:

```bash
make web
./build/aeroroute_server
```

Alternatively, compile manually:

```bash
mkdir -p build
g++ -std=c++17 -O2 -I. -Iroute_visualizer/server route_visualizer/server/server.cpp FlightGraph.cpp -pthread -o build/aeroroute_server
./build/aeroroute_server
```

Open the following URL in your browser:

**http://localhost:8080**

## Technologies Used

- **Language:** C++17, JavaScript
- **Frontend:** HTML, CSS, JavaScript
- **Backend:** C++ HTTP Server, Node.js
- **Algorithms:** Haversine Formula, Floyd–Warshall Algorithm
- **Deployment:** Docker, Render
- **Version Control:** Git and GitHub

---

**AeroRoute – Finding the Shortest Path Between Airports.**