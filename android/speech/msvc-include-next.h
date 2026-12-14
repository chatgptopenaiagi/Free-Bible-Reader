// eSpeak NG compatibility headers feature-test this Clang/GCC extension.
// MSVC has no include_next implementation, so use upstream's fallback.
#ifndef __has_include_next
#define __has_include_next(path) 0
#endif
