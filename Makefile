CXX ?= g++
CXXFLAGS := -std=c++17 -O2 -Wall -Wextra -I. -Iroute_visualizer/server
LDFLAGS := -pthread

BUILD_DIR := build
TERMINAL_BIN := $(BUILD_DIR)/aeroroute_terminal
WEB_BIN := $(BUILD_DIR)/aeroroute_server

.PHONY: all terminal web run-terminal run-web clean

all: terminal web

$(BUILD_DIR):
	mkdir -p $(BUILD_DIR)

terminal: $(BUILD_DIR)
	$(CXX) -std=c++17 -O2 -I. main.cpp FlightGraph.cpp -o $(TERMINAL_BIN)

web: $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) route_visualizer/server/server.cpp FlightGraph.cpp -o $(WEB_BIN) $(LDFLAGS)

run-terminal: terminal
	./$(TERMINAL_BIN)

run-web: web
	./$(WEB_BIN)

clean:
	rm -rf $(BUILD_DIR)
