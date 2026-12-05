#ifndef JSON_UTILS_HPP
#define JSON_UTILS_HPP

#include "Airport.h"
#include <iomanip>
#include <sstream>
#include <string>

namespace aerojson {

inline std::string escapeString(const std::string& input) {
    std::ostringstream oss;
    for (unsigned char c : input) {
        switch (c) {
            case '"':  oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default:
                if (c < 0x20) {
                    oss << "\\u"
                        << std::hex << std::setw(4) << std::setfill('0')
                        << static_cast<int>(c)
                        << std::dec;
                } else {
                    oss << static_cast<char>(c);
                }
                break;
        }
    }
    return oss.str();
}

inline std::string quote(const std::string& s) {
    return "\"" + escapeString(s) + "\"";
}

inline std::string formatDouble(double val, int precision = 6) {
    std::ostringstream oss;
    oss << std::fixed << std::setprecision(precision) << val;
    return oss.str();
}

inline std::string airportToJson(const Airport& a) {
    std::ostringstream oss;
    oss << "{"
        << "\"code\":" << quote(a.code) << ","
        << "\"name\":" << quote(a.name) << ","
        << "\"latitude\":" << formatDouble(a.latitude, 4) << ","
        << "\"longitude\":" << formatDouble(a.longitude, 4)
        << "}";
    return oss.str();
}

inline std::string errorJson(const std::string& message, const std::string& code = "BAD_REQUEST") {
    std::ostringstream oss;
    oss << "{"
        << "\"error\":" << quote(message) << ","
        << "\"code\":" << quote(code)
        << "}";
    return oss.str();
}

} // namespace aerojson

#endif
