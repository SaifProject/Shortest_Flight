cmake_minimum_required(VERSION 3.14)
project(AeroRouteFlightRouting VERSION 1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)

# Terminal executable (untouched original console app)
add_executable(aeroroute_terminal
    main.cpp
    FlightGraph.cpp
)
target_include_directories(aeroroute_terminal PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

# Web GUI C++ HTTP server wrapper inside route_visualizer/server
add_executable(aeroroute_server
    route_visualizer/server/server.cpp
    FlightGraph.cpp
)
target_include_directories(aeroroute_server PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
    ${CMAKE_CURRENT_SOURCE_DIR}/route_visualizer/server
)
target_link_libraries(aeroroute_server PRIVATE Threads::Threads)
if(WIN32)
    target_link_libraries(aeroroute_server PRIVATE ws2_32)
endif()
