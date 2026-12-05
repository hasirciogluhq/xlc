// e2e peer of crt_cxx.xl: C++ that needs the C++ runtime. A static constructor fills `names`
// before main, and cxxWork throws and catches an exception, so a link that misses the
// constructors or the unwind tables gives another value or aborts. cxxWork(7) is 42.
#include <stdexcept>
#include <string>
#include <vector>

static std::vector<std::string> names;

struct Init {
    Init() { names.push_back("x"); }
} init;

extern "C" int cxxWork(int n) {
    try {
        if (n > 3) throw std::runtime_error("big");
        return 1;
    } catch (const std::exception& e) {
        return (int)names.size() * 40 + (int)std::string(e.what()).size() - 1;
    }
}
