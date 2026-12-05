#ifndef AERO_HTTP_SERVER_HPP
#define AERO_HTTP_SERVER_HPP

#include <algorithm>
#include <atomic>
#include <cctype>
#include <cstring>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#ifdef _WIN32
  #ifndef NOMINMAX
    #define NOMINMAX
  #endif
  #include <winsock2.h>
  #include <ws2tcpip.h>
  #include <windows.h>
  #pragma comment(lib, "ws2_32.lib")
  using SocketHandle = SOCKET;
  constexpr SocketHandle INVALID_SOCK = INVALID_SOCKET;
#else
  #include <arpa/inet.h>
  #include <csignal>
  #include <mutex>
  #include <netinet/in.h>
  #include <sys/socket.h>
  #include <thread>
  #include <unistd.h>
  using SocketHandle = int;
  constexpr SocketHandle INVALID_SOCK = -1;
#endif

namespace aerohttp {

// Portable mutex wrapper supporting both POSIX std::mutex and older Windows MinGW32 (win32 threads)
#ifdef _WIN32
class Mutex {
public:
    Mutex() { InitializeCriticalSection(&cs_); }
    ~Mutex() { DeleteCriticalSection(&cs_); }
    Mutex(const Mutex&) = delete;
    Mutex& operator=(const Mutex&) = delete;
    void lock() { EnterCriticalSection(&cs_); }
    void unlock() { LeaveCriticalSection(&cs_); }
private:
    CRITICAL_SECTION cs_;
};
#else
using Mutex = std::mutex;
#endif

class LockGuard {
public:
    explicit LockGuard(Mutex& m) : m_(m) { m_.lock(); }
    ~LockGuard() { m_.unlock(); }
    LockGuard(const LockGuard&) = delete;
    LockGuard& operator=(const LockGuard&) = delete;
private:
    Mutex& m_;
};

struct Request {
    std::string method;
    std::string path;
    std::map<std::string, std::string> params;

    bool has_param(const std::string& key) const {
        return params.find(key) != params.end();
    }

    std::string get_param_value(const std::string& key) const {
        auto it = params.find(key);
        return (it != params.end()) ? it->second : "";
    }
};

struct Response {
    int status = 200;
    std::string content_type = "application/json; charset=utf-8";
    std::string body;

    void set_content(const std::string& content, const std::string& type) {
        body = content;
        content_type = type;
    }
};

using Handler = std::function<void(const Request&, Response&)>;

class Server {
public:
    Server() : running_(false), listenSock_(INVALID_SOCK) {}

    void Get(const std::string& pattern, Handler handler) {
        getRoutes_[pattern] = std::move(handler);
    }

    void set_mount_point(const std::string& mountPrefix, const std::string& localDir) {
        mountPrefix_ = mountPrefix;
        staticDir_ = localDir;
        if (!staticDir_.empty() && staticDir_.back() == '/') {
            staticDir_.pop_back();
        }
    }

    void stop() {
        running_ = false;
        if (listenSock_ != INVALID_SOCK) {
            closeSocket(listenSock_);
            listenSock_ = INVALID_SOCK;
        }
    }

    bool listen(const std::string& host, int port) {
#ifdef _WIN32
        WSADATA wsaData;
        if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) {
            std::cerr << "WSAStartup failed.\n";
            return false;
        }
#else
        std::signal(SIGPIPE, SIG_IGN);
#endif

        listenSock_ = ::socket(AF_INET, SOCK_STREAM, 0);
        if (listenSock_ == INVALID_SOCK) {
            std::cerr << "Failed to create socket.\n";
            return false;
        }

        int opt = 1;
#ifdef _WIN32
        setsockopt(listenSock_, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));
#else
        setsockopt(listenSock_, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));
#endif

        sockaddr_in addr{};
        addr.sin_family = AF_INET;
        addr.sin_port = htons(static_cast<uint16_t>(port));
        if (host == "0.0.0.0" || host.empty()) {
            addr.sin_addr.s_addr = INADDR_ANY;
        } else {
            addr.sin_addr.s_addr = inet_addr(host.c_str());
        }

        if (::bind(listenSock_, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) < 0) {
            std::cerr << "Failed to bind to " << host << ":" << port << "\n";
            closeSocket(listenSock_);
            listenSock_ = INVALID_SOCK;
            return false;
        }

        if (::listen(listenSock_, 64) < 0) {
            std::cerr << "Failed to listen on port " << port << "\n";
            closeSocket(listenSock_);
            listenSock_ = INVALID_SOCK;
            return false;
        }

        running_ = true;
        while (running_) {
            sockaddr_in clientAddr{};
#ifdef _WIN32
            int clientLen = sizeof(clientAddr);
#else
            socklen_t clientLen = sizeof(clientAddr);
#endif
            SocketHandle clientSock = ::accept(listenSock_, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
            if (clientSock == INVALID_SOCK) {
                if (!running_) break;
                continue;
            }
#ifdef _WIN32
            ClientTask* task = new ClientTask{this, clientSock};
            HANDLE threadHandle = CreateThread(nullptr, 0, &Server::clientThreadProc, task, 0, nullptr);
            if (threadHandle != nullptr) {
                CloseHandle(threadHandle);
            } else {
                delete task;
                handleClient(clientSock);
            }
#else
            std::thread([this, clientSock]() {
                this->handleClient(clientSock);
            }).detach();
#endif
        }

        return true;
    }

private:
    std::atomic<bool> running_;
    SocketHandle listenSock_;
    std::map<std::string, Handler> getRoutes_;
    std::string mountPrefix_;
    std::string staticDir_;

#ifdef _WIN32
    struct ClientTask {
        Server* self;
        SocketHandle sock;
    };

    static DWORD WINAPI clientThreadProc(LPVOID param) {
        ClientTask* task = static_cast<ClientTask*>(param);
        if (task) {
            task->self->handleClient(task->sock);
            delete task;
        }
        return 0;
    }
#endif

    static void closeSocket(SocketHandle sock) {
#ifdef _WIN32
        closesocket(sock);
#else
        ::close(sock);
#endif
    }

    static std::string urlDecode(const std::string& src) {
        std::string out;
        out.reserve(src.size());
        for (size_t i = 0; i < src.size(); ++i) {
            if (src[i] == '%' && i + 2 < src.size() &&
                std::isxdigit(static_cast<unsigned char>(src[i + 1])) &&
                std::isxdigit(static_cast<unsigned char>(src[i + 2]))) {
                int val = 0;
                std::istringstream iss(src.substr(i + 1, 2));
                iss >> std::hex >> val;
                out.push_back(static_cast<char>(val));
                i += 2;
            } else if (src[i] == '+') {
                out.push_back(' ');
            } else {
                out.push_back(src[i]);
            }
        }
        return out;
    }

    static std::string statusText(int code) {
        switch (code) {
            case 200: return "OK";
            case 204: return "No Content";
            case 400: return "Bad Request";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 500: return "Internal Server Error";
            default:  return "OK";
        }
    }

    static std::string mimeType(const std::string& filepath) {
        auto dot = filepath.find_last_of('.');
        if (dot == std::string::npos) return "application/octet-stream";
        std::string ext = filepath.substr(dot);
        std::transform(ext.begin(), ext.end(), ext.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (ext == ".html") return "text/html; charset=utf-8";
        if (ext == ".css")  return "text/css; charset=utf-8";
        if (ext == ".js")   return "application/javascript; charset=utf-8";
        if (ext == ".json") return "application/json; charset=utf-8";
        if (ext == ".svg")  return "image/svg+xml";
        if (ext == ".png")  return "image/png";
        if (ext == ".ico")  return "image/x-icon";
        if (ext == ".csv")  return "text/csv; charset=utf-8";
        return "application/octet-stream";
    }

    static bool readFileBinary(const std::string& path, std::string& out) {
        std::ifstream ifs(path, std::ios::binary);
        if (!ifs.is_open()) return false;
        std::ostringstream oss;
        oss << ifs.rdbuf();
        out = oss.str();
        return true;
    }

    void handleClient(SocketHandle sock) {
        std::string rawRequest;
        char buffer[4096];
        while (true) {
            int n = ::recv(sock, buffer, sizeof(buffer), 0);
            if (n <= 0) break;
            rawRequest.append(buffer, static_cast<size_t>(n));
            if (rawRequest.find("\r\n\r\n") != std::string::npos || rawRequest.size() > 32768) {
                break;
            }
        }

        if (rawRequest.empty()) {
            closeSocket(sock);
            return;
        }

        std::istringstream reqStream(rawRequest);
        std::string method, target, version;
        reqStream >> method >> target >> version;

        Request req;
        req.method = method;

        size_t qPos = target.find('?');
        if (qPos == std::string::npos) {
            req.path = urlDecode(target);
        } else {
            req.path = urlDecode(target.substr(0, qPos));
            std::string query = target.substr(qPos + 1);
            std::istringstream qStream(query);
            std::string pair;
            while (std::getline(qStream, pair, '&')) {
                if (pair.empty()) continue;
                size_t eqPos = pair.find('=');
                if (eqPos == std::string::npos) {
                    req.params[urlDecode(pair)] = "";
                } else {
                    req.params[urlDecode(pair.substr(0, eqPos))] = urlDecode(pair.substr(eqPos + 1));
                }
            }
        }

        Response res;

        if (req.method == "OPTIONS") {
            res.status = 204;
            res.body = "";
        } else if (req.method == "GET") {
            auto routeIt = getRoutes_.find(req.path);
            if (routeIt != getRoutes_.end()) {
                try {
                    routeIt->second(req, res);
                } catch (const std::exception& ex) {
                    res.status = 500;
                    res.set_content("{\"error\":\"" + std::string(ex.what()) + "\"}", "application/json; charset=utf-8");
                }
            } else if (!staticDir_.empty() && req.path.rfind("/api/", 0) != 0) {
                std::string relPath = req.path;
                if (relPath == "/" || relPath.empty()) {
                    relPath = "/index.html";
                }
                if (relPath.find("..") != std::string::npos) {
                    res.status = 400;
                    res.set_content("Invalid path", "text/plain; charset=utf-8");
                } else {
                    std::string fullPath = staticDir_ + relPath;
                    std::string content;
                    if (readFileBinary(fullPath, content)) {
                        res.status = 200;
                        res.set_content(content, mimeType(fullPath));
                    } else {
                        res.status = 404;
                        res.set_content("Not found", "text/plain; charset=utf-8");
                    }
                }
            } else {
                res.status = 404;
                res.set_content("{\"error\":\"Endpoint not found\"}", "application/json; charset=utf-8");
            }
        } else {
            res.status = 405;
            res.set_content("{\"error\":\"Method not allowed\"}", "application/json; charset=utf-8");
        }

        std::ostringstream httpRes;
        httpRes << "HTTP/1.1 " << res.status << " " << statusText(res.status) << "\r\n"
                << "Content-Type: " << res.content_type << "\r\n"
                << "Content-Length: " << res.body.size() << "\r\n"
                << "Access-Control-Allow-Origin: *\r\n"
                << "Access-Control-Allow-Methods: GET, OPTIONS\r\n"
                << "Access-Control-Allow-Headers: Content-Type\r\n"
                << "Cache-Control: no-store\r\n"
                << "Connection: close\r\n"
                << "\r\n"
                << res.body;

        std::string payload = httpRes.str();
        size_t sent = 0;
        while (sent < payload.size()) {
            int n = ::send(sock, payload.data() + sent, static_cast<int>(payload.size() - sent), 0);
            if (n <= 0) break;
            sent += static_cast<size_t>(n);
        }

        closeSocket(sock);
    }
};

} // namespace aerohttp

#endif
