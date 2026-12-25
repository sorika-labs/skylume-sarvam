cmake_minimum_required(VERSION 3.21)

cmake_policy(SET CMP0091 NEW)
project(apricity_native_ugrep LANGUAGES C CXX)

if(NOT MSVC)
  message(FATAL_ERROR "Apricity Windows ugrep must be built with MSVC")
endif()

foreach(source_name UGREP PCRE2 ZLIB BZIP2 ZSTD BROTLI)
  if(NOT DEFINED APRICITY_${source_name}_SOURCE_DIR)
    message(FATAL_ERROR "Missing APRICITY_${source_name}_SOURCE_DIR")
  endif()
endforeach()

if(NOT DEFINED APRICITY_UGREP_OUTPUT_DIR)
  message(FATAL_ERROR "Missing APRICITY_UGREP_OUTPUT_DIR")
endif()

set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)

# 随机构建目录不能进入最终 PE，否则同版本工具无法跨 CLI 复用同一份 runtime cache。
if(DEFINED APRICITY_BUILD_PATH)
  add_compile_options("/pathmap:${APRICITY_BUILD_PATH}=apricity-native-search")
endif()

set(BUILD_STATIC_LIBS ON CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_8 ON CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_16 OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_32 OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2GREP OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(PCRE2_SHOW_REPORT OFF CACHE BOOL "" FORCE)
set(PCRE2_STATIC_RUNTIME ON CACHE BOOL "" FORCE)
set(PCRE2_SUPPORT_JIT ON CACHE BOOL "" FORCE)
add_subdirectory("${APRICITY_PCRE2_SOURCE_DIR}" pcre2 EXCLUDE_FROM_ALL)

set(SKIP_INSTALL_ALL ON CACHE BOOL "" FORCE)
add_subdirectory("${APRICITY_ZLIB_SOURCE_DIR}" zlib EXCLUDE_FROM_ALL)

add_library(apricity_bzip2 STATIC
  "${APRICITY_BZIP2_SOURCE_DIR}/blocksort.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/huffman.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/crctable.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/randtable.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/compress.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/decompress.c"
  "${APRICITY_BZIP2_SOURCE_DIR}/bzlib.c"
)
target_compile_definitions(apricity_bzip2 PRIVATE _CRT_SECURE_NO_WARNINGS)
target_include_directories(apricity_bzip2 PUBLIC "${APRICITY_BZIP2_SOURCE_DIR}")

set(ZSTD_BUILD_CONTRIB OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_PROGRAMS OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_SHARED OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_STATIC ON CACHE BOOL "" FORCE)
set(ZSTD_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(ZSTD_USE_STATIC_RUNTIME ON CACHE BOOL "" FORCE)
add_subdirectory("${APRICITY_ZSTD_SOURCE_DIR}/build/cmake" zstd EXCLUDE_FROM_ALL)

set(BROTLI_BUNDLED_MODE ON CACHE BOOL "" FORCE)
add_subdirectory("${APRICITY_BROTLI_SOURCE_DIR}" brotli EXCLUDE_FROM_ALL)

set(APRICITY_VIIZ_SOURCE_DIR "${APRICITY_UGREP_SOURCE_DIR}/lzma/C")
add_library(apricity_viiz STATIC
  "${APRICITY_VIIZ_SOURCE_DIR}/viizip.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zAlloc.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zArcIn.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zBuf.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zBuf2.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zCrc.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zCrcOpt.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zDec.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zFile.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/7zStream.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Bcj2.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Bra.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Bra86.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/BraIA64.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/CpuArch.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Delta.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Lzma2Dec.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/LzmaDec.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Ppmd7.c"
  "${APRICITY_VIIZ_SOURCE_DIR}/Ppmd7Dec.c"
)
target_compile_definitions(apricity_viiz PRIVATE
  Z7_PPMD_SUPPORT
  Z7_EXTRACT_ONLY
  NDEBUG
  _CRT_SECURE_NO_WARNINGS
)
target_include_directories(apricity_viiz PUBLIC "${APRICITY_VIIZ_SOURCE_DIR}")

set(APRICITY_REFLEX_SOURCES
  "${APRICITY_UGREP_SOURCE_DIR}/lib/block_scripts.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/composer.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/convert.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/debug.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/error.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/input.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/language_scripts.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/letter_case.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/letter_scripts.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/matcher.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/pattern.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/posix.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/simd.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/unicode.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/lib/utf8.cpp"
)

add_library(apricity_reflex STATIC ${APRICITY_REFLEX_SOURCES})
target_compile_definitions(apricity_reflex PRIVATE WITH_NO_CODEGEN)

add_executable(ugrep
  "${APRICITY_UGREP_SOURCE_DIR}/src/ugrep.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/cnf.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/glob.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/output.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/query.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/screen.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/stats.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/vkey.cpp"
  "${APRICITY_UGREP_SOURCE_DIR}/src/zopen.c"
)

add_library(apricity_ugrep_contract INTERFACE)
target_compile_definitions(apricity_ugrep_contract INTERFACE
  HAVE_LIBBROTLI
  HAVE_LIBBZ2
  HAVE_LIBZ
  HAVE_LIBZSTD
  HAVE_PCRE2
  NDEBUG
  PCRE2_STATIC
  WITH_COLOR
  WITH_NO_INDENT
  _CONSOLE
  _CRT_NONSTDC_NO_WARNINGS
  _CRT_SECURE_NO_WARNINGS
)
if(CMAKE_GENERATOR_PLATFORM STREQUAL "ARM64")
  target_compile_definitions(apricity_ugrep_contract INTERFACE HAVE_NEON)
else()
  target_compile_definitions(apricity_ugrep_contract INTERFACE HAVE_SSE2)
endif()
target_compile_features(apricity_ugrep_contract INTERFACE cxx_std_17)
# ugrep 固定源码是无 BOM UTF-8；中文 Windows 按 CP936 解析时会触发 C4819/C1070，并改写 UTF-8 字符串字面量。
target_compile_options(apricity_ugrep_contract INTERFACE
  /utf-8
  $<$<COMPILE_LANGUAGE:CXX>:/EHsc>
)
target_include_directories(apricity_ugrep_contract INTERFACE
  "${APRICITY_UGREP_SOURCE_DIR}/include"
  "${APRICITY_UGREP_SOURCE_DIR}/src"
  "${APRICITY_VIIZ_SOURCE_DIR}"
)

target_link_libraries(apricity_reflex PRIVATE apricity_ugrep_contract pcre2-8-static)
target_link_libraries(ugrep PRIVATE
  apricity_ugrep_contract
  apricity_reflex
  apricity_viiz
  pcre2-8-static
  zlibstatic
  apricity_bzip2
  libzstd_static
  brotlienc
  brotlidec
  brotlicommon
)
target_link_options(ugrep PRIVATE /Brepro)
set_target_properties(ugrep PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${APRICITY_UGREP_OUTPUT_DIR}"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${APRICITY_UGREP_OUTPUT_DIR}"
)
