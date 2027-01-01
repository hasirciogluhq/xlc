# Changelog

## [1.0.0-rc.40](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.39...v1.0.0-rc.40) (2027-01-01)


### Features

* **codegen:** stdcall, fastcall and thiscall functions ([a102d3c](https://github.com/hasirciogluhq/xlc/commit/a102d3ce819a268ae41423e487a1ee09256951d4))
* **codegen:** the frame data of i686 in the PDB ([060cbe6](https://github.com/hasirciogluhq/xlc/commit/060cbe6052e410698dc6543b5f56b587bd698e7c))
* **codegen:** try and panics on the exception handling of Windows on i686 ([c49f144](https://github.com/hasirciogluhq/xlc/commit/c49f144f4f6a28de052a7c031042dded5c597c6c))
* **codegen:** Windows drivers for i686, and control flow guard for drivers ([73e139d](https://github.com/hasirciogluhq/xlc/commit/73e139dfa6239ae2ebc57ba6d1d13ab1c2dc83cd))
* **link:** C++ objects on the Universal CRT for i686, and thread_local variables with constructors ([d4e81ab](https://github.com/hasirciogluhq/xlc/commit/d4e81ab5be4ba34bb85eb9245485d5e1d0c793de))
* **link:** the shadow stack of Windows x64, --cet=on and /CETCOMPAT ([8cfdae3](https://github.com/hasirciogluhq/xlc/commit/8cfdae37d47dd2d7c46e191d69702c38895454bd))


### Bug Fixes

* **link:** a function reached through its own import slot is a target of control flow guard ([402abe6](https://github.com/hasirciogluhq/xlc/commit/402abe6dca4561501695aa7e4784b8527cec66a8))
* **link:** integers of 64 bits become floats with one rounding on i686, also under Windows on Arm ([34c84d0](https://github.com/hasirciogluhq/xlc/commit/34c84d0267b5c9cf381a90a336fd15d03e9eb1a1))
* **link:** one word more in the aligned frames of cl.exe on i686 ([01b6c71](https://github.com/hasirciogluhq/xlc/commit/01b6c7186614557f90a524b99b256197c6dd3fa4))
* **link:** the aligned frame of cl.exe on i686 has the word more only with a catch ([7dcdad3](https://github.com/hasirciogluhq/xlc/commit/7dcdad39b22d78ba6baa4812b67dd16f7e16f869))
* **link:** the conversion of a signed integer to a float keeps ecx ([49d7f2f](https://github.com/hasirciogluhq/xlc/commit/49d7f2f8952cb6441f48f1fc39ba72733dda9b8d))

## [1.0.0-rc.39](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.38...v1.0.0-rc.39) (2027-01-01)


### Bug Fixes

* **opt:** two pointers before one loop both get their value ([39ed4eb](https://github.com/hasirciogluhq/xlc/commit/39ed4eb7c71c5329fada1bdada7c241e0d718da1))


### Performance

* **codegen:** a local without a register gets one for an innermost loop ([9187e39](https://github.com/hasirciogluhq/xlc/commit/9187e39c4d558640622ed0124821701aa4cbabe0))
* **codegen:** an element behind the counter needs no sum and a choice of a sum adds itself ([1f68f87](https://github.com/hasirciogluhq/xlc/commit/1f68f871b3a1f786deea74ff1dccfa6c7e54d4fb))
* **codegen:** registers go to locals by weight and by the spans in which they live ([c1b44c3](https://github.com/hasirciogluhq/xlc/commit/c1b44c343ae218ab65f1ff7d4497c706b9cede0c))
* **opt:** a branch that stores one of the two values it compared is a choice ([3b704be](https://github.com/hasirciogluhq/xlc/commit/3b704becc62e374013c37fdc50377ac4d48032d6))
* **opt:** a load at the start of a loop reads what the turn before had at hand ([1f7b77b](https://github.com/hasirciogluhq/xlc/commit/1f7b77badb835ef032dc3ed3b64cd0aaea7b39a6))
* **opt:** a small aggregate is stored field by field ([aff3c87](https://github.com/hasirciogluhq/xlc/commit/aff3c879f7f015956963f157afcb784bedb6aca0))
* **opt:** a table row whose elements change under two conditions is filled without jumps ([246d652](https://github.com/hasirciogluhq/xlc/commit/246d65272fd5b17031b37409d20615ad283304c0))
* **opt:** a test is passed by from every way that knows its outcome ([3ccf53a](https://github.com/hasirciogluhq/xlc/commit/3ccf53a1a14ce8469e892e973c0c4f4a3b2215ac))
* **opt:** copies are read through, neighbours share a moving pointer and counters stand still in unrolled turns ([b75a38a](https://github.com/hasirciogluhq/xlc/commit/b75a38adecc7a40ad8cc1efae6dff4529696f67c))
* **opt:** pointers through a cast go away and a view is two locals ([c5724ed](https://github.com/hasirciogluhq/xlc/commit/c5724ede4dcf5f902c0e3f1d678d87fb97a49497))
* **opt:** simplify-cfg and grid cost less ([af27922](https://github.com/hasirciogluhq/xlc/commit/af2792220ab9c1870a1173bab3b4cf94114c72f1))
* **opt:** the address of a local that is only lent keeps it out of no register ([1ec27b5](https://github.com/hasirciogluhq/xlc/commit/1ec27b599accc347dd7d2dbc49d1b98bf648266c))
* **opt:** the least of a few sums computes each sum once ([b4c1c5f](https://github.com/hasirciogluhq/xlc/commit/b4c1c5fd03c4effa9eddde4ed5bf36b74d231bff))

## [1.0.0-rc.38](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.37...v1.0.0-rc.38) (2026-12-31)


### Bug Fixes

* **analysis:** refuse a pointer to a local that was dropped at the end of its block ([f9454e9](https://github.com/hasirciogluhq/xlc/commit/f9454e99955652be06946973ad007e95149e0aac)), refs [#87](https://github.com/hasirciogluhq/xlc/issues/87)
* **analysis:** refuse the address of a local that a called function stores through another argument ([109e3f9](https://github.com/hasirciogluhq/xlc/commit/109e3f93ad836506d8952646d27290d1db0dd32a)), refs [#78](https://github.com/hasirciogluhq/xlc/issues/78)
* **compiler:** ranges, slices, layouts and conversions of the open issues ([c60e979](https://github.com/hasirciogluhq/xlc/commit/c60e97917599787141fa6d8154cefdb447453450)), refs [#79](https://github.com/hasirciogluhq/xlc/issues/79) [#81](https://github.com/hasirciogluhq/xlc/issues/81) [#82](https://github.com/hasirciogluhq/xlc/issues/82) [#83](https://github.com/hasirciogluhq/xlc/issues/83) [#84](https://github.com/hasirciogluhq/xlc/issues/84) [#85](https://github.com/hasirciogluhq/xlc/issues/85) [#88](https://github.com/hasirciogluhq/xlc/issues/88) [#89](https://github.com/hasirciogluhq/xlc/issues/89) [#90](https://github.com/hasirciogluhq/xlc/issues/90) [#91](https://github.com/hasirciogluhq/xlc/issues/91) [#92](https://github.com/hasirciogluhq/xlc/issues/92)
* **lower:** drop the stored fields when init panics ([8241a47](https://github.com/hasirciogluhq/xlc/commit/8241a47183d88bb237395932b5771c94740f7174)), refs [#86](https://github.com/hasirciogluhq/xlc/issues/86)

## [1.0.0-rc.37](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.36...v1.0.0-rc.37) (2026-12-30)


### Features

* **codegen:** wasm32-unknown-unknown, a module that a page calls and that calls the page ([2ed134b](https://github.com/hasirciogluhq/xlc/commit/2ed134b8ab6374e3367091ab8753250294b790ed))
* **interp:** code made of memory.copy and memory.fill runs at compile time ([18872b3](https://github.com/hasirciogluhq/xlc/commit/18872b3acb3495eadf60aba6f210ea8c53af7ad7))
* **opt:** pushes with room run without the test for it, and sums under a condition get vectors ([483f17c](https://github.com/hasirciogluhq/xlc/commit/483f17c3b8faf70b3c7ef99f85e4b48b2e2b3bd6))


### Performance

* **codegen:** keep more locals in registers and join shifts on arm64 ([2da32e4](https://github.com/hasirciogluhq/xlc/commit/2da32e42e040eeb535d9bf53f32caf290a44e2a2))
* **codegen:** wasm32 makes tail calls, copies memory in bulk and writes modules a sixth smaller ([06f0781](https://github.com/hasirciogluhq/xlc/commit/06f0781293786e9628c59ab34960fc34dfd6a784))

## [1.0.0-rc.36](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.35...v1.0.0-rc.36) (2026-12-30)


### Features

* **opt:** a loop for the least or the greatest element compares blocks of vectors ([1060912](https://github.com/hasirciogluhq/xlc/commit/1060912e8d43e88fc4f6d661bfdaf9291f6df38c))
* **opt:** a loop that writes under a condition compares and writes blocks of vectors ([42f2b3e](https://github.com/hasirciogluhq/xlc/commit/42f2b3eb0f79ad379725b5c6a6b4c5c68e914f29))


### Bug Fixes

* **codegen:** a local or parameter of a type aligned to more than the stack gets an aligned address ([34de0b5](https://github.com/hasirciogluhq/xlc/commit/34de0b52f673f7a36ae2b11330ce37e544120c63))
* **lower:** a temporary of a do-while condition is dropped on every test ([f1239e0](https://github.com/hasirciogluhq/xlc/commit/f1239e0c9876360a7afeb110f28fff7dddbb2a76))
* **lower:** the condition and the step of a for run what they hoist on every round ([aae08d7](https://github.com/hasirciogluhq/xlc/commit/aae08d70c232169b0a4fc1f225f70d246ed43657))

## [1.0.0-rc.35](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.34...v1.0.0-rc.35) (2026-12-30)


### Features

* **codegen:** the arm64 assembler knows carry chains, vectors, SHA, AES and pmull ([1406ae5](https://github.com/hasirciogluhq/xlc/commit/1406ae5986fe22ffc2b75027c34f1f546de9d7af))
* **codegen:** the x86 assembler knows xmm and ymm, carry chains, SHA, AES and pclmulqdq ([f854614](https://github.com/hasirciogluhq/xlc/commit/f854614132c6b36a58c7fcb9c158fc3b0bb5f450))
* **lower:** builtins for one CPU instruction: mulHigh, bit counts, byteSwap, rotations, sqrt ([6a58eec](https://github.com/hasirciogluhq/xlc/commit/6a58eec2583d1ed24b40f9b121bf0063866f2b2f))

## [1.0.0-rc.34](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.33...v1.0.0-rc.34) (2026-12-29)


### Bug Fixes

* **lower:** an exported alias can be used from another module ([8d5957e](https://github.com/hasirciogluhq/xlc/commit/8d5957efbcec476aece5f28d3a0a95bcbe21d805))

## [1.0.0-rc.33](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.32...v1.0.0-rc.33) (2026-12-28)


### Features

* **serve:** imports, fills, extraction, drop hints, expansion, runs and remarks ([e48a6a8](https://github.com/hasirciogluhq/xlc/commit/e48a6a83987d1b474e61b5dee3cc996e8b875f37))
* **serve:** references, rename, outline, signatures, tokens, calls, names and fixes ([d8dc573](https://github.com/hasirciogluhq/xlc/commit/d8dc573e04f469ef48d9b2533bae55a881d93375))


### Bug Fixes

* **analysis:** a defer in a try reads its locals before their drops ([694ccd0](https://github.com/hasirciogluhq/xlc/commit/694ccd05ebc2c8e4944d6903e79807bd38de3a80))
* **interp:** a compile-time call of a generic function with an error does not crash ([749c18c](https://github.com/hasirciogluhq/xlc/commit/749c18cb3df3a58b302733249ca01f36dc0d369c))
* **lower:** an alias of a class is called like the class ([749c18c](https://github.com/hasirciogluhq/xlc/commit/749c18cb3df3a58b302733249ca01f36dc0d369c))
* **lower:** operands run in the order they are written ([749c18c](https://github.com/hasirciogluhq/xlc/commit/749c18cb3df3a58b302733249ca01f36dc0d369c))
* **lower:** the call of a type that is no class is E0709 ([749c18c](https://github.com/hasirciogluhq/xlc/commit/749c18cb3df3a58b302733249ca01f36dc0d369c))
* **sema:** a function with an unknown parameter type has no type as a value ([8505c29](https://github.com/hasirciogluhq/xlc/commit/8505c297bea2707790bb3606c9c1f3460c24ccd8))
* **serve:** signature help on a parameter of unknown type does not crash ([e48a6a8](https://github.com/hasirciogluhq/xlc/commit/e48a6a83987d1b474e61b5dee3cc996e8b875f37))

## [1.0.0-rc.32](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.31...v1.0.0-rc.32) (2026-12-28)


### Features

* **serve:** layouts, values and hints for the editor ([6e8a2ea](https://github.com/hasirciogluhq/xlc/commit/6e8a2eac171c797260cdb834acb53b3d11ed0c8a))

## [1.0.0-rc.31](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.30...v1.0.0-rc.31) (2026-12-28)


### Bug Fixes

* **lower:** the value of `f()?` in a switch is dropped when the switch ends ([502adfa](https://github.com/hasirciogluhq/xlc/commit/502adfa9637ee8ffc579a27f9ed859f66bd17f40))
* **opt:** a parameter the body writes once is not a local with one value ([62afcc7](https://github.com/hasirciogluhq/xlc/commit/62afcc733af62ca53ada2ebfd205b2c9e0f7ebf5))

## [1.0.0-rc.30](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.29...v1.0.0-rc.30) (2026-12-28)


### ⚠ BREAKING CHANGES

* **parser:** `define` makes a constant only, a macro is written with `macro`

### Features

* **parser:** `define` makes a constant only, a macro is written with `macro` ([4d35990](https://github.com/hasirciogluhq/xlc/commit/4d3599018b26116813c01270e12efb1fed0d00ef))


### Bug Fixes

* **lower:** a variant or an operator result behind `&` is dropped when the block ends ([c1ccd0f](https://github.com/hasirciogluhq/xlc/commit/c1ccd0f15ec83ef46a782d71d09a534e200f7056))
* **parser:** a variant of a payload enum may be named Data or Tag ([e6e250d](https://github.com/hasirciogluhq/xlc/commit/e6e250ddd3690ea56a6b2c34205afba465c90abd))

## [1.0.0-rc.29](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.28...v1.0.0-rc.29) (2026-12-28)


### Features

* **link:** C++ and DLLs on the Universal CRT, merged manifests ([#68](https://github.com/hasirciogluhq/xlc/issues/68)) ([b6bc961](https://github.com/hasirciogluhq/xlc/commit/b6bc9616059257fec075dadb1b8b6fe8dc194229))


### Performance

* **codegen:** small loops stay in one cache line on macOS arm64, a cset needs no second compare ([7f3018b](https://github.com/hasirciogluhq/xlc/commit/7f3018b6b480571a33ec28882a70c44aa6a82772))
* **opt:** a load just made is not made again when its index changes in the loop ([57ceff2](https://github.com/hasirciogluhq/xlc/commit/57ceff2e2f30ee0e42ee30d37a683d4d08bab730))
* **opt:** fields of a local stay in registers over a loop, loops that count down get vectors ([6772350](https://github.com/hasirciogluhq/xlc/commit/6772350f948c8910abf3913918293cc9e8d3aa2d))

## [1.0.0-rc.28](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.27...v1.0.0-rc.28) (2026-12-28)


### Features

* **codegen:** --gs keeps the arrays of a frame above its other locals ([f87bc29](https://github.com/hasirciogluhq/xlc/commit/f87bc2964afa4224fc52fd0060e0874da431acff))
* **codegen:** --gs, --crt=ucrt with own import tables, more CodeView records ([#65](https://github.com/hasirciogluhq/xlc/issues/65)) ([7319846](https://github.com/hasirciogluhq/xlc/commit/7319846ad7f5167dccbacbd974c7d55b73394d36))
* **link:** the comparison with link.exe, --gs keeps arrays above other locals ([#67](https://github.com/hasirciogluhq/xlc/issues/67)) ([11393c9](https://github.com/hasirciogluhq/xlc/commit/11393c98f28e9fa8e0de7ab96a87eaec2df854cb))


### Bug Fixes

* **link:** no base relocation for another name of a number, type names and the linker module as link.exe writes them ([4dd7bd2](https://github.com/hasirciogluhq/xlc/commit/4dd7bd2d33e7cdf269dc17016484f6ee7b2f9027))
* **link:** the PDB keeps another name of a type that is only declared ([a89474b](https://github.com/hasirciogluhq/xlc/commit/a89474ba06bf72fcb19fe462cc2a41e631a48ead))
* **sema:** a base class is resolved in one place, so an alias and module.Name keep its fields ([91e857d](https://github.com/hasirciogluhq/xlc/commit/91e857de81c5d69874d034898dc3e6800f5bb872))


### Performance

* **codegen:** a cast between 64-bit integers does not stop a select ([249d670](https://github.com/hasirciogluhq/xlc/commit/249d670354371b29dd181a75ec07fb759bc9b148))
* **opt:** a remainder of a value below twice its divisor is one subtraction ([3b6b692](https://github.com/hasirciogluhq/xlc/commit/3b6b692ce6f009b057ce13d3a836762128ad5656))
* **opt:** unroll loops that write a local more than once ([a02fd4e](https://github.com/hasirciogluhq/xlc/commit/a02fd4ed3d3756795498c9a3903f8bc3ec9017c6))

## [1.0.0-rc.27](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.26...v1.0.0-rc.27) (2026-12-28)


### Features

* **harness:** run keeps built programs and can pass the streams through ([d9afd0a](https://github.com/hasirciogluhq/xlc/commit/d9afd0a8a93bdb80ca15958897bc07a79869386e))
* **hooks:** project hooks in xlang refuse rule breaks and report syntax errors ([960302e](https://github.com/hasirciogluhq/xlc/commit/960302e89778ad803eae5b4a696f15c498d9e980))
* **interp:** the description of a class names its base class ([1196519](https://github.com/hasirciogluhq/xlc/commit/1196519928ef7658a59214101094942f86efdfb0))
* **link:** drop unreached and equal COMDAT sections of a PE image ([2361c24](https://github.com/hasirciogluhq/xlc/commit/2361c24ad622d7627a90487d8bd1b8e4fa3b2be8))
* **link:** more of link.exe for the MSVC targets ([#63](https://github.com/hasirciogluhq/xlc/issues/63)) ([bf2f229](https://github.com/hasirciogluhq/xlc/commit/bf2f2291449555da98585fd523b83082f417b585))
* **link:** put Natvis and Source Link files into the PDB ([d1fa051](https://github.com/hasirciogluhq/xlc/commit/d1fa0510ea2536f169df0f45e2457bff5f7cf267))
* **link:** read and write bigobj objects ([16f76dc](https://github.com/hasirciogluhq/xlc/commit/16f76dc6f8168008ba8fe0173e3103ad0de13774))
* **link:** start the C runtime in a DLL ([7425a71](https://github.com/hasirciogluhq/xlc/commit/7425a71cebbb0171d814e23e28af2d1260005d88))
* **link:** take resources and embed a manifest in a PE image ([c1a4195](https://github.com/hasirciogluhq/xlc/commit/c1a419558bb11eae9630b05501c752df695e3a22))
* **link:** take the export forms and image options of link.exe ([b6a9104](https://github.com/hasirciogluhq/xlc/commit/b6a910427b1674470b4d922af60b73029038d24a))
* **link:** write the tables of /safeseh and /guard:cf ([43d5a4f](https://github.com/hasirciogluhq/xlc/commit/43d5a4f07f98d7bc1bd0ccef911c6f9be2c58cac))


### Bug Fixes

* **codegen:** a scalar local without a value is zero on x86-64, i686 and arm32 ([ed54584](https://github.com/hasirciogluhq/xlc/commit/ed54584c85b0993717bd1b5aa510e430b5989a20))
* **codegen:** an output without -g names its sources the same on every host ([97c9e22](https://github.com/hasirciogluhq/xlc/commit/97c9e22aad35193f8a43a06d8be62ca1331b3326))
* **lower:** each generic overload reads the type names of its body in its own list ([d987ff6](https://github.com/hasirciogluhq/xlc/commit/d987ff609aa8a1adef28deee6eb069dae7fd3be8))
* **sema:** a macro without its mark is an error, an overloaded generic method no longer crashes ([ae28991](https://github.com/hasirciogluhq/xlc/commit/ae2899139689daed261a1f2f5d1263c23676483a))


### Performance

* **mir:** a function that gets a known comparison is copied for it ([57c2d74](https://github.com/hasirciogluhq/xlc/commit/57c2d745a2fa3aa51af52262c531b8296f9b4bf5))
* **mir:** unborrow looks only at bodies that take the address of a local ([a064322](https://github.com/hasirciogluhq/xlc/commit/a06432251ee6220b1ddac30dbb8b9b029db50e57))
* **opt:** options and tuples of a loop live in registers ([6bc3cff](https://github.com/hasirciogluhq/xlc/commit/6bc3cff4365af1687195172840d5ba5692f4e1ed))

## [1.0.0-rc.26](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.25...v1.0.0-rc.26) (2026-12-27)


### Performance

* **codegen:** a branch back to the start of a loop is one jump ([4eda112](https://github.com/hasirciogluhq/xlc/commit/4eda1124eecd6fb9500a49fa8d6cf7db30a534a3))
* **mir:** a field that a store may change is read once, behind a test before the loop ([41f08ac](https://github.com/hasirciogluhq/xlc/commit/41f08ac05b873401807c0b3b133a669029a9b794))

## [1.0.0-rc.25](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.24...v1.0.0-rc.25) (2026-12-27)


### Features

* **bench:** the report opens with a summary and no table has more than 7 columns ([674be9c](https://github.com/hasirciogluhq/xlc/commit/674be9ca520085018ac6ed1ace5daf34d5c4b849))


### Performance

* **arm64:** a small loop does not lie across a page on macOS ([823aa8a](https://github.com/hasirciogluhq/xlc/commit/823aa8a386c264dfc5c214161a344d0f9ba801ff))
* **mir:** a field of a local in memory is read once and before the loop ([efb6d92](https://github.com/hasirciogluhq/xlc/commit/efb6d92ef4b191fcfb3652fcb31a2c931a863c8e))
* **mir:** a loop that counts equal elements compares 16 bytes at a time ([4efa578](https://github.com/hasirciogluhq/xlc/commit/4efa57828cc33ba3a10d0f800fc017ea0cc7b7f7))
* **mir:** a loop that looks for an element compares two vectors at a time ([3de1e2b](https://github.com/hasirciogluhq/xlc/commit/3de1e2bcf45b5ce2f29468ca34cdc5a215991951))
* **mir:** a short text literal is appended with one or two stores ([359623d](https://github.com/hasirciogluhq/xlc/commit/359623d817731a1e37cacce32d1493e18a74dfd8))
* **mir:** a three-way comparison and its test become one comparison ([d6dccc6](https://github.com/hasirciogluhq/xlc/commit/d6dccc68e7c730f375572576e2bfe928524e3a1e))
* **mir:** a value computed into memory is known behind its store ([9d90687](https://github.com/hasirciogluhq/xlc/commit/9d90687960b45e2a8e44874f7e8c8927320698ce))
* **mir:** an element that the next turn reads again stays in a local ([79d1f96](https://github.com/hasirciogluhq/xlc/commit/79d1f9616d0f7b6653cf23887698c46f5dfc4a09))
* **mir:** equal products of a loop counter share one variable ([d62dff9](https://github.com/hasirciogluhq/xlc/commit/d62dff9063daf235e725eb3bb7eac1822616f3d2))

## [1.0.0-rc.24](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.23...v1.0.0-rc.24) (2026-12-27)


### Features

* **codegen:** a debugger shows a pointer the optimizer took away as the value it pointed to ([1609d00](https://github.com/hasirciogluhq/xlc/commit/1609d0089ba73892f602ae1aea592ee550f26a4a))
* **quick:** prove files, run single unit suites and show how the checks are used ([9a2bf30](https://github.com/hasirciogluhq/xlc/commit/9a2bf306245fb022fdb9b390a0e40cd8a6d47720))


### Bug Fixes

* **codegen:** floats in nested structs and arrays make a float aggregate in a C call on arm64 and arm32 ([2c4ba12](https://github.com/hasirciogluhq/xlc/commit/2c4ba124831368a38d0fc4efd5f6fd21425a2756))
* **codegen:** reach elements past 2 GiB and refuse offsets that do not fit ([93d596c](https://github.com/hasirciogluhq/xlc/commit/93d596c25e10320ffc5145a039ccefc7aebbdc69))
* **contracts:** a failed contract names its file by the module ([d5e6bc6](https://github.com/hasirciogluhq/xlc/commit/d5e6bc695385bbc99b24b6b47553f64d752b5346))
* **link:** refuse targets a relocation field cannot hold ([b3b6726](https://github.com/hasirciogluhq/xlc/commit/b3b67267025d141ea9a9a3fca726d2f27267f335))
* **lower:** a condition whose type has no value to test is an error ([e160027](https://github.com/hasirciogluhq/xlc/commit/e1600276a54d51cf18f3edff5747f017f00d12b1))
* **lower:** a constant without a value, such as a division by zero, is an error where it stands ([6ac134c](https://github.com/hasirciogluhq/xlc/commit/6ac134c5990412c20c3f2cb73eb9f876c8b4ed09))
* **lower:** an unknown return type of a method and a call of no function are errors ([bed3e95](https://github.com/hasirciogluhq/xlc/commit/bed3e95b17e2705d64fd7237a2bed01c8c879807))
* **mir:** -g changes no instruction: a pointer to one local goes with it too ([f21e559](https://github.com/hasirciogluhq/xlc/commit/f21e5593bee8133874ea9f80e1802c23e80accf8))
* **sema:** a type larger than the address space is an error ([29545b5](https://github.com/hasirciogluhq/xlc/commit/29545b5c05492713b16f42c8d902967822a14b00))
* **sema:** compute constants as the program does at run time ([6ba8fba](https://github.com/hasirciogluhq/xlc/commit/6ba8fba073cfcca891249397bef3620a11d6da03))
* **sema:** constants compare, shift, multiply and wrap with their sign ([2078a94](https://github.com/hasirciogluhq/xlc/commit/2078a943b156c4cc491c60d66e5fa93e9132626b))
* **unit:** the hashes of the compile-time results do not name the compiler ([cdb7abf](https://github.com/hasirciogluhq/xlc/commit/cdb7abf4ce353fd095e542377783a4c249d373c5))


### Performance

* **mir:** a function parameter that is the same in the whole program is called directly ([31a77d7](https://github.com/hasirciogluhq/xlc/commit/31a77d7b710323c49f92b595dcd75a91e57e4cf8))
* **mir:** a hash of one number is inlined and its loops go away ([841d1ea](https://github.com/hasirciogluhq/xlc/commit/841d1eaa31cb781e8c39671f69ef884708b079f8))
* **mir:** a pointer to one local becomes the local, and the inliner takes callees that free one ([52b23be](https://github.com/hasirciogluhq/xlc/commit/52b23bef9c8c710a104dd69246d0747d9c2f6020))
* **mir:** a widened fill stores a vector made once before the loop ([7c23c3d](https://github.com/hasirciogluhq/xlc/commit/7c23c3d291d43810bb9863c8466d736e934ef2fa))
* **mir:** bit counts and byte swaps written out become one instruction ([209f3b3](https://github.com/hasirciogluhq/xlc/commit/209f3b3adebfe175ee480c9bc2feb298a65dc579))
* **mir:** byte loads and stores of one wider value become one access ([ed64205](https://github.com/hasirciogluhq/xlc/commit/ed64205964f5670f64b574328a3bbbc145484282))
* **mir:** shifts and table reads proven in range need no guard ([85ed98f](https://github.com/hasirciogluhq/xlc/commit/85ed98f0f7c09a50431174ea848ab8e902c3aa3c))

## [1.0.0-rc.23](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.22...v1.0.0-rc.23) (2026-12-26)


### Features

* **cache:** delete what no build used for 30 days ([cec5e4a](https://github.com/hasirciogluhq/xlc/commit/cec5e4aee2f2120aa114810ae928c1fe66ca4b0e))
* **cache:** keep the stdlib and packages ready for all programs ([4d0e618](https://github.com/hasirciogluhq/xlc/commit/4d0e618ca6237f26b57945e83d55304114d65539))
* **cache:** units and --incremental work together ([ced68e2](https://github.com/hasirciogluhq/xlc/commit/ced68e24aeaa1fedaf5bf266bff7abdf0a65a0a3))
* **driver:** unload, INIT and PAGE sections, fast fail, --kernel ([2af76e0](https://github.com/hasirciogluhq/xlc/commit/2af76e076b1d484f8f499cdb4539c49f197d0280))
* **interp:** default values for the parameters of attribute functions ([21bcea5](https://github.com/hasirciogluhq/xlc/commit/21bcea579cacf409aa08852d30192f5edf4204df))
* **link:** export lists check Windows imports, imports by ordinal ([ff76c43](https://github.com/hasirciogluhq/xlc/commit/ff76c43e4fa969c4c477bf9071c20e60ec40b9b5))
* **lower:** [@library](https://github.com/library) on a declared global imports data ([f2c96da](https://github.com/hasirciogluhq/xlc/commit/f2c96da974e34ad3dd75049feb9c2780a69a6f2d))
* **lower:** a pointer lends the view its type declares ([62e1862](https://github.com/hasirciogluhq/xlc/commit/62e18620ca134505fb7ea4b11a2bcc407ac4783d))
* **lower:** default values of parameters ([788e473](https://github.com/hasirciogluhq/xlc/commit/788e4733a9aa8aec4e8d65380740c614334fb0c4))
* **serve:** symbol and complete in --serve, in place of --query and --overlay ([72f6dfb](https://github.com/hasirciogluhq/xlc/commit/72f6dfbf6063ddb3605c16432fd21ee5033b64f5))
* **serve:** xlc --serve checks the open files of an editor ([f633367](https://github.com/hasirciogluhq/xlc/commit/f6333672ca192353c84fbc4b50f66596a9b8a1a0))
* **session:** a compilation nobody waits for stops, ready units one at a time ([6aca377](https://github.com/hasirciogluhq/xlc/commit/6aca37708817af46254c0a017fdeec51d302c832))
* **unit:** units a caller has given up are not looked for again ([5667ade](https://github.com/hasirciogluhq/xlc/commit/5667adeb62b2c3de9d5f916d085c1db2e3211296))
* **util:** memory regions and guarded panics for a process that compiles again ([079b2f9](https://github.com/hasirciogluhq/xlc/commit/079b2f945d26becef1f51a686c28462fd95a4a78))


### Bug Fixes

* **cache:** a directory in the place of a cache file is a miss ([38e11b6](https://github.com/hasirciogluhq/xlc/commit/38e11b69b25a06734d2308fdcb4b39d5f59a3e0b))
* **cache:** a module's hash holds its whole import cycle and the impls of modules it does not import ([dd1f98d](https://github.com/hasirciogluhq/xlc/commit/dd1f98d23a65ec708395163e71856d84d8bf7984))
* **cache:** check cached objects and write them under unique names ([b0b22b3](https://github.com/hasirciogluhq/xlc/commit/b0b22b300aa40998fde3b14114d8292f321f81a3))
* **cache:** name an object also by the source path it holds ([1e65f3e](https://github.com/hasirciogluhq/xlc/commit/1e65f3edd51b9e5bb6f025df66c4897e0026831a))
* **lower:** a syscall argument is one register ([da065db](https://github.com/hasirciogluhq/xlc/commit/da065db219812de64b59fa227ae672142e505665))
* **lower:** an error in a loop condition no longer crashes the check for a missing return ([4e61f7c](https://github.com/hasirciogluhq/xlc/commit/4e61f7c1282abd5358d09714ac00063930a93241))
* **lower:** give both branches of a ternary one type ([6378956](https://github.com/hasirciogluhq/xlc/commit/6378956958467c3c81c65099f9b8b2e1f6b71759))
* **lower:** with only a personality, a try is left and operands are owned ([3b668d2](https://github.com/hasirciogluhq/xlc/commit/3b668d269916428c539898a17edd658203806508))
* **meta:** bind the arguments of an attribute by name, index and type ([b54a1ef](https://github.com/hasirciogluhq/xlc/commit/b54a1ef92bccd01bb916430a5ce91361aea3b455))


### Performance

* **lower:** follow each change once in the check of lent payloads ([af3ca0c](https://github.com/hasirciogluhq/xlc/commit/af3ca0c7465a4410254c438978cee640483c9c9b))
* **serve:** a check does the work of the modules that changed ([1539cc2](https://github.com/hasirciogluhq/xlc/commit/1539cc2234acb10d2120f27adf3c712e0aecb07c))
* **serve:** a source file whose text is as before is not parsed again ([9fbaa27](https://github.com/hasirciogluhq/xlc/commit/9fbaa2758b09315855f3b83216ef51393d8c0a58))

## [1.0.0-rc.22](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.21...v1.0.0-rc.22) (2026-12-25)


### Features

* **cli:** report the progress of a run with --progress text|json ([89c9191](https://github.com/hasirciogluhq/xlc/commit/89c91917885d195e01f599834e63488c64d3d1f3))

## [1.0.0-rc.21](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.20...v1.0.0-rc.21) (2026-12-25)


### Features

* **codegen:** thread-local globals and weak declarations ([66c8718](https://github.com/hasirciogluhq/xlc/commit/66c87182897c74808e57d2b1592ffcc0e541099f))


### Bug Fixes

* **link:** a DLL with thread-locals always has an import ([66c8718](https://github.com/hasirciogluhq/xlc/commit/66c87182897c74808e57d2b1592ffcc0e541099f))

## [1.0.0-rc.20](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.19...v1.0.0-rc.20) (2026-12-25)


### Features

* **asm:** rdseed, rdrand, .byte and the arm64 random number registers ([4248aa9](https://github.com/hasirciogluhq/xlc/commit/4248aa94bd5f97cdf05d936d881c403a6719dfaa))
* **codegen:** try, defer and panics on Windows exception handling, arm64 ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **codegen:** try, defer and panics on Windows exception handling, x86-64 ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **lexer:** string literals of several lines and raw string literals ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **link:** the PDB holds the debug information of C and C++ objects ([980d4c9](https://github.com/hasirciogluhq/xlc/commit/980d4c9dedcb1111534dd8576d7f1755d97d130c))
* **lower:** `fn(c)(...)`, function pointers of the C calling convention ([cfabc97](https://github.com/hasirciogluhq/xlc/commit/cfabc9734a3122fd0008ecd578e9228518152f3d))
* **lower:** `static fn` of a type, and `super.init(...)` with arguments ([d29df31](https://github.com/hasirciogluhq/xlc/commit/d29df3113ab9b7734db75449b530adcb34ec1ba3))
* **lower:** a switch with every member of an enum needs no return after it ([4f5f872](https://github.com/hasirciogluhq/xlc/commit/4f5f872b2f23a8b60c8cfc692cb019ed42dce1a5))
* **lower:** ranges, `str` and nested variants in the patterns of a `case` ([3da82b9](https://github.com/hasirciogluhq/xlc/commit/3da82b9f8350b612d820088fd5c551a88ab0ae07))
* **lower:** W0779 for a field that no `init` builds ([5714dc2](https://github.com/hasirciogluhq/xlc/commit/5714dc2bcdf35533d11f00ddcc221db1d5ce199a))
* **parser:** a keyword can be an argument of an attribute ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **parser:** a line that starts with `.` continues the expression above it ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **sema:** a const initializer reads other consts and joins strings ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **session:** the builtin definition fpu tells whether the target has float registers ([749aee6](https://github.com/hasirciogluhq/xlc/commit/749aee6738213b5b2e66467f026b0643a337c555))


### Bug Fixes

* **analysis:** a parameter and a local copied into each other no longer hang the compiler ([d477ecd](https://github.com/hasirciogluhq/xlc/commit/d477ecd5e8fc5768601f753ce151003fea794603))
* **analysis:** valid programs E0780 and E0756 refused by mistake compile ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **cli:** the cache of a cross build lands in its directory ([047eebd](https://github.com/hasirciogluhq/xlc/commit/047eebd80e0bf4550cbf2cb8900051e15c4da14c))
* **codegen:** -O2 -g no longer stops at a call that is a jump ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **codegen:** a global is aligned as its type and its [@align](https://github.com/align)(N) say ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **codegen:** a panic runs the cleanups of functions in every object ([685a36e](https://github.com/hasirciogluhq/xlc/commit/685a36e65cc100923789f7eb85e197130a55eda5))
* **codegen:** link.exe takes the objects of xlc: the function table is in code order ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **codegen:** run the right cleanups when a panic unwinds ([3f956ed](https://github.com/hasirciogluhq/xlc/commit/3f956edbbea42fede9db2ef01992c974f25560a6))
* double drop in array literals, a compiler hang, and W0779 for unbuilt fields ([673f113](https://github.com/hasirciogluhq/xlc/commit/673f11371610cb1e3309b938d09eccc297d4b370))
* **link:** crtbegin.o comes from a GCC for Linux only ([6542127](https://github.com/hasirciogluhq/xlc/commit/654212717063d881c5cbe2179cd6dac3567cd7dd))
* **link:** the PDB names a link.exe version debuggers trust, no empty CodeView subsection ([679753e](https://github.com/hasirciogluhq/xlc/commit/679753e93d46ed56218748db61affcd12f1679af))
* **lower:** `return` without a value in a function that returns one is E0764 ([80bda0e](https://github.com/hasirciogluhq/xlc/commit/80bda0e89ca0f8335bc348d4d69aa94e0cf65cc7))
* **lower:** a `[@naked](https://github.com/naked)` function in a C function pointer is its own address ([1d11bdb](https://github.com/hasirciogluhq/xlc/commit/1d11bdb953ebd10c0255e03ce7602638a27e6c7a))
* **lower:** a `case` that takes the payload moves the local it switches on ([da4901b](https://github.com/hasirciogluhq/xlc/commit/da4901b4af5188cc7b7fef5802466e5c94ae0846))
* **lower:** a builtin operator on operands it has no meaning for is E0709 ([a6d7826](https://github.com/hasirciogluhq/xlc/commit/a6d7826c1f7e87b035ad90cb3263e687dcf26f74))
* **lower:** a call of a closure behind a pointer or in a field has its type ([dac6733](https://github.com/hasirciogluhq/xlc/commit/dac6733bedfe7232d263d2e46f3d690908b5dbcc))
* **lower:** a class inherits the impl methods of its base classes ([0a1930e](https://github.com/hasirciogluhq/xlc/commit/0a1930ecc7d15fcb504135799fde9e97a2350cc6))
* **lower:** a function of the program does not replace an OS function of the same name ([b66fb0a](https://github.com/hasirciogluhq/xlc/commit/b66fb0adbde9976e842e1ab925afbcf1147b0c87))
* **lower:** a generic function imported under another name is called ([6433c84](https://github.com/hasirciogluhq/xlc/commit/6433c84c221a18fb2481d1a6b35b593fb6589012))
* **lower:** a landing pad drops no local that was never assigned ([7305b6c](https://github.com/hasirciogluhq/xlc/commit/7305b6c38a35c2bd6034517610bb3852d687493e))
* **lower:** a local declared without a value drops what is stored through a pointer or a field ([377be9b](https://github.com/hasirciogluhq/xlc/commit/377be9b7de3c1d3d31c8c871f71e50c78f8a17d7))
* **lower:** a local declared without a value drops what is stored through a pointer or a field ([e7dfee4](https://github.com/hasirciogluhq/xlc/commit/e7dfee47808b738e84cd0c2fd90e6d047e1f7e79))
* **lower:** a mutable slice fits the read-only slice of an overload ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **lower:** a named value moved into an array literal is dropped once ([78057ce](https://github.com/hasirciogluhq/xlc/commit/78057ce4da63a0c76e4f878feefaa88b2dcb4419))
* **lower:** a panic drops the finished operands of the unfinished expression ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **lower:** the value of an expression statement is dropped once ([a9c3477](https://github.com/hasirciogluhq/xlc/commit/a9c3477b9e5a462ed6c89e1f8449107df2ce8291))
* **parser:** a line that starts with `&&` or `||` continues the expression ([25f79c2](https://github.com/hasirciogluhq/xlc/commit/25f79c21eadde49c5c60214537aeb4a53d7615ad))
* **parser:** a statement with a closure keeps its value ([af82dbe](https://github.com/hasirciogluhq/xlc/commit/af82dbe3ef896b048a01b0127d75144506e760f3))
* paths of cross builds, and crtbegin.o with mingw installed ([2cabfe4](https://github.com/hasirciogluhq/xlc/commit/2cabfe4a61e333a841334895143302970cd0648b))
* **sema:** a `define` and an interface of a namespace import are used like imported names ([cd90220](https://github.com/hasirciogluhq/xlc/commit/cd902200382aefe3ab430106d1e563e3f943e201))
* **sema:** an attribute function gets field types with their type arguments ([c96ca14](https://github.com/hasirciogluhq/xlc/commit/c96ca14514cc95593fb4338e9fe1777baf7bfd21))
* **session:** a file named by a full and by a relative path is one module ([b7a77c1](https://github.com/hasirciogluhq/xlc/commit/b7a77c169d43fe5b8eb8dd3e3d63d14abb1d7daf))
* **session:** an `index.xl` next to the root file is a module of its own ([fe0a29c](https://github.com/hasirciogluhq/xlc/commit/fe0a29cac660921d144a2c9214e00787970f8f80))
* **session:** one module key per module, however the root file is named ([da07114](https://github.com/hasirciogluhq/xlc/commit/da071141edadc5d668ad2cb5c211997c48c2c477))
* silent compiler bugs for rc.20 ([63a006a](https://github.com/hasirciogluhq/xlc/commit/63a006ad9e0ee07c1d2041cfeb3dc3f1b0e20fe1))
* str ordering, nil interfaces, OS function names, generic import aliases, index.xl ([d9e9a1d](https://github.com/hasirciogluhq/xlc/commit/d9e9a1d5b52dae8399de6dbc480a158a72346c78))

## [1.0.0-rc.19](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.18...v1.0.0-rc.19) (2026-12-25)


### Features

* **bench:** C, C++ and Python twins, build modes, and two compilers measured in turns ([47b89ce](https://github.com/hasirciogluhq/xlc/commit/47b89cec78dc4af1ec1160b9be7675639bf563db))
* **cli:** --dump-mir=positions prints the source positions of the machine code ([6b79979](https://github.com/hasirciogluhq/xlc/commit/6b79979b83513645c634fe20a3044cf63d1f1287))
* **cli:** --sysroot and --crt modes for Windows ([26d0bab](https://github.com/hasirciogluhq/xlc/commit/26d0bab1832c728dec38f17d48176508d5aa6d63))
* **codegen:** -g names inlined calls, covers the code of units and takes a level (-g0, -g1, -g2) ([96975b4](https://github.com/hasirciogluhq/xlc/commit/96975b4f133555e20c50873e4bb769e894f25e7d))
* **codegen:** -g shows the variables of optimized code while their values live, in registers, slots and split structs ([334f0ad](https://github.com/hasirciogluhq/xlc/commit/334f0ad0671bbfd339c23866e2dde4c73d33f8b8))
* **codegen:** -g writes the DWARF line information into ELF and Mach-O objects ([f28ed9d](https://github.com/hasirciogluhq/xlc/commit/f28ed9d312a70742330c6756967d9b6cff0175e1))
* **codegen:** -g2 describes variables, globals and types, and every function has call frame information ([1fa21fc](https://github.com/hasirciogluhq/xlc/commit/1fa21fc9f3800320165a4b276d37a74ec7f5eb42))
* **codegen:** a run-time backtrace table names the functions and lines of a program's own frames (--backtrace=on|off) ([60afe7b](https://github.com/hasirciogluhq/xlc/commit/60afe7b766759f709aa8d7a29c6271d9d71d7259))
* **codegen:** bare-metal programs on arm64 ([297a0ec](https://github.com/hasirciogluhq/xlc/commit/297a0ec0b0eeb5bc1427aaf3ca60992cf449bd5e))
* **codegen:** bare-metal programs on Cortex-M ([3caf210](https://github.com/hasirciogluhq/xlc/commit/3caf2107607e9c1cd0a3e07988735340d9da38ed))
* **codegen:** bare-metal programs on x86-64 ([c692e32](https://github.com/hasirciogluhq/xlc/commit/c692e32df45f8574a5a47d96fdd896287d51b326))
* **codegen:** full Windows x64 unwind data ([0b28edf](https://github.com/hasirciogluhq/xlc/commit/0b28edf7c999859a1674ff07d4d5f7614889a131))
* **codegen:** tail calls of other functions are jumps, and the inline and noinline attributes ([d351529](https://github.com/hasirciogluhq/xlc/commit/d351529102c423f2635695bc0436882c931d1467))
* **codegen:** the arm64 selector records source positions ([620d7a8](https://github.com/hasirciogluhq/xlc/commit/620d7a8657e5857a00514363ef764c6d21f2f884))
* **codegen:** the DWARF 5 line information of an object from its position table ([2fcfb2f](https://github.com/hasirciogluhq/xlc/commit/2fcfb2f04cd9a384e7d9d9f93ca4142f638cf40f))
* **codegen:** the table of source positions a selector fills per function ([3019788](https://github.com/hasirciogluhq/xlc/commit/3019788611ee2bb479fac96c5a209ee09df63d8b))
* **codegen:** x86-64, i686 and arm32 record the source position of their code ([f77bbc0](https://github.com/hasirciogluhq/xlc/commit/f77bbc01c47187a2fd10d197927816a518d77f05))
* **generics:** constraints on type parameters ([1ef0938](https://github.com/hasirciogluhq/xlc/commit/1ef09386c2da7036101bd76fc8433054a353fb94))
* **link:** --emit=driver builds Windows kernel-mode drivers ([24ebf5a](https://github.com/hasirciogluhq/xlc/commit/24ebf5ab0b31222a4ff0ba042fc1233b6c0e9819))
* **link:** -g keeps the debug sections in ELF programs and shared libraries ([f21849e](https://github.com/hasirciogluhq/xlc/commit/f21849e050a325c547233191f61c53f1ece26658))
* **link:** -g writes a .dSYM bundle next to a macOS output ([c7bb8d0](https://github.com/hasirciogluhq/xlc/commit/c7bb8d00d716d5aeb78d52b4b0b13d182a27a64e))
* **link:** -g writes CodeView and a PDB for Windows, x86-64 Windows gets unwind data, and variables have their places ([02f3ba3](https://github.com/hasirciogluhq/xlc/commit/02f3ba32b361dc3231810ae990d8bb73b7a02b49))
* **link:** refuse a driver that imports a user-mode library ([800e2e8](https://github.com/hasirciogluhq/xlc/commit/800e2e808ac7360a915ad898dae004df1b977ba9))
* **lower:** impl of an interface for a built-in type or an enum ([220dd53](https://github.com/hasirciogluhq/xlc/commit/220dd539b1c2d83f7889a83fc06581f761aa6725))
* **macro:** the macro keyword, variadic macros, function macros, and rounds of expansion ([6967519](https://github.com/hasirciogluhq/xlc/commit/6967519b2c6c151ec8288370021134dc872ea87c))
* **mir:** inlined code names its call, and a moved bounds check keeps its line ([c261b4f](https://github.com/hasirciogluhq/xlc/commit/c261b4fa9b06e6d3b8937f85152c92a60cf7dec6))
* **query:** answer an editor's questions about a place in a source file ([99bfb7e](https://github.com/hasirciogluhq/xlc/commit/99bfb7ee93d2053df4a4a2c9ee7d02a3812272d6))
* **tools:** bench_langs, six languages in the quick bench, an output folder and the source of each compiler ([bcebe02](https://github.com/hasirciogluhq/xlc/commit/bcebe027b4e1d656969d33baab88e68572fa64b3))
* **tools:** quick checks of the compiler as an MCP server and a command line ([5fb924b](https://github.com/hasirciogluhq/xlc/commit/5fb924b7186fb7fb94d73398b6658e5e8c598a4d))
* **tools:** smoke takes steps, bench_compiler inputs and threads, dump lists the calls left ([65d90c4](https://github.com/hasirciogluhq/xlc/commit/65d90c44dd7d1e3a237bdf20fdd9e6e2dc042041))
* **verify:** proofs about floats, and the clauses of a declare fn stand for its code ([963202e](https://github.com/hasirciogluhq/xlc/commit/963202eb513b6fccdabfcf9c013abc9fc27be9f8))
* **verify:** xlc --verify proves contracts and proof functions for every input ([b65e39a](https://github.com/hasirciogluhq/xlc/commit/b65e39aca71d75799c0eafe43a1aa64c199ee77e))


### Bug Fixes

* **action:** pick the newest xlc release that has an archive for the runner ([7cdab8f](https://github.com/hasirciogluhq/xlc/commit/7cdab8f32e1c77616c15bf5da188060dee7b578c))
* **codegen:** arm64 atomics run on ARMv8.0 ([859b2c4](https://github.com/hasirciogluhq/xlc/commit/859b2c49dfda57762ba0119f0dd43218d0c331fa))
* **codegen:** CodeView names source files by absolute paths a Windows debugger can split ([4ed9576](https://github.com/hasirciogluhq/xlc/commit/4ed9576e85bff8b5e09fb662e863ecf52b1297bf))
* **codegen:** i686 and arm32 check the high word of a 64-bit index ([3a07906](https://github.com/hasirciogluhq/xlc/commit/3a079065198820a79cf046affd523e43054bbf3e))
* **codegen:** x86-64 peephole pass no longer panics when the new code of a function is longer ([f7b79b9](https://github.com/hasirciogluhq/xlc/commit/f7b79b9a2e6d3ff127e631a76746b3a107632e28))
* **link:** find a library in a directory of more than 64 files ([c993ad5](https://github.com/hasirciogluhq/xlc/commit/c993ad571077c29ec32dbac2f93e440ea91a6006))
* **lower:** `delete` of an interface value, or of any value that is no pointer, is E0788 ([352e735](https://github.com/hasirciogluhq/xlc/commit/352e7355f228592e6b2841323814c363f9d70715))
* **lower:** a call through any other value has the result type of its function pointer ([299a653](https://github.com/hasirciogluhq/xlc/commit/299a6533a4fa42aa7c666e656730576a699e1962))
* **lower:** a cast of a value to its own type is the value itself ([632b168](https://github.com/hasirciogluhq/xlc/commit/632b168270f385bbd5725eb24a5f8e4ba73ccc67))
* **lower:** a comparison of a `str` or a number with a pointer is E0709 ([b9f4a12](https://github.com/hasirciogluhq/xlc/commit/b9f4a121673da493cc286bc68f3222ccb0a71bdc))
* **lower:** do not crash on a block const whose initializer has no type ([35fa98e](https://github.com/hasirciogluhq/xlc/commit/35fa98e1699b6a87bd1d41968381a92df9892d1d))
* **lower:** payload enums take operator functions, and `==` on them without one is E0709 ([db65d35](https://github.com/hasirciogluhq/xlc/commit/db65d35838cb0217a68aeeb312668982a7172abe))
* **macro:** code of an imported macro has the place of the call in errors and backtraces ([0e85c99](https://github.com/hasirciogluhq/xlc/commit/0e85c997f2eb65b48528cb6ea5cb7476cf28fac2))
* **mir:** a short circuit leaves no write of the bool it skips, and the layout test expects the rotated loop ([4f75a39](https://github.com/hasirciogluhq/xlc/commit/4f75a395b9e271572b8334d2a0cebc65ca0ffbee))
* **sema:** an attribute that nothing reads is W0777 ([21f3b36](https://github.com/hasirciogluhq/xlc/commit/21f3b36a2df7d7f042168c19a1829880a5a5a954))
* **sema:** the body of a generic interface impl may name its type parameters ([dda3c7c](https://github.com/hasirciogluhq/xlc/commit/dda3c7c30187067da0b617a5bae6fe05b6446b17))
* the merged branches agree on the diagnostic count and the C runtime switch ([d8bee29](https://github.com/hasirciogluhq/xlc/commit/d8bee294d68663432c91be92b61cc6a39ecc80c8))
* **tools:** the Windows cross check runs in a folder of the bottle's drive C ([a67561e](https://github.com/hasirciogluhq/xlc/commit/a67561eda303a0d1f009776dae7d49c57c661c3c))


### Performance

* **codegen:** arm32 places are memory operands and simple operands skip the stack ([78b8a8a](https://github.com/hasirciogluhq/xlc/commit/78b8a8a4b51bc7a59d4d87c789073bf86c4d783c))
* **codegen:** arm64 call arguments are computed straight in x0-x7 and d0-d7 ([2584a71](https://github.com/hasirciogluhq/xlc/commit/2584a7110e98b9daf3a1e0e1f9524985fdf83139))
* **codegen:** arm64 frames under 4096 bytes take one word, a zero array fill is a block of zeros ([e8e02dc](https://github.com/hasirciogluhq/xlc/commit/e8e02dc84337020141c08a6328437ccd734d47b7))
* **codegen:** arm64 selects two locals with one test, returns early before the prolog, and has ror, bic, tst and shifted operands ([62b930e](https://github.com/hasirciogluhq/xlc/commit/62b930eef5c249379a0c8ee331beac396260ee57))
* **codegen:** arm64 takes && and || with ccmp, tests bits with tbz, and a peephole pass cleans the code ([5647d79](https://github.com/hasirciogluhq/xlc/commit/5647d79b8ed3a14e56760d5d57893eb80b58e022))
* **codegen:** build a repeated array with one block of zeroes or one copy on x86-64, i686 and arm32 ([2991af2](https://github.com/hasirciogluhq/xlc/commit/2991af2ab86b115059cbeb74b53bda56b2afd5d4))
* **codegen:** i686 uses memory and immediate operands and keeps simple indexes in ecx ([406b95c](https://github.com/hasirciogluhq/xlc/commit/406b95c9bf82bd7e237ccc991dc701b6bf4f9cd2))
* **codegen:** integer switches become jump tables and compare trees ([e200d91](https://github.com/hasirciogluhq/xlc/commit/e200d91b8fe9e894a6d18d5106018e9d3b4b7f5d))
* **codegen:** long copies and zero blocks move 32 bytes per turn on arm64 and x86-64 ([180b96f](https://github.com/hasirciogluhq/xlc/commit/180b96fd948172e8e26761fd4d450366ce0024da))
* **codegen:** paths that need no frame run before the prolog, on x86-64 and Windows arm64 too ([f15b4ca](https://github.com/hasirciogluhq/xlc/commit/f15b4ca8297fa477a307bb97a449cd5a2c244595))
* **codegen:** wide copy and fill loops, divisions by constants as multiplies, wide constants out of loops ([9349337](https://github.com/hasirciogluhq/xlc/commit/93493373791e904fc178c83711ff198838b769b2))
* **codegen:** x86-64 float locals live in xmm registers, with xmm6-15 saved on Windows ([ab00785](https://github.com/hasirciogluhq/xlc/commit/ab007854e2cf21e11bc8a115ed67f8b27f5670b9))
* **codegen:** x86-64 has a peephole pass, short branches and no sub rsp for an empty frame ([0a04fd7](https://github.com/hasirciogluhq/xlc/commit/0a04fd713d863ba45b6e927c30fa539919c5d519))
* **codegen:** x86-64 keeps a waiting operand in a register and computes right operands and indexes in place ([c55780b](https://github.com/hasirciogluhq/xlc/commit/c55780b3366bac4ea16feec167ec18e4c381f67b))
* **codegen:** x86-64 leaves out needless extensions and loads a right operand straight into rcx ([634ee55](https://github.com/hasirciogluhq/xlc/commit/634ee55d75e0ba2cf149727da1ebb5468f3309b2))
* **codegen:** x86-64 loads call arguments straight into their registers and writes constants to memory ([859a96a](https://github.com/hasirciogluhq/xlc/commit/859a96ac21c581c305995dc57d12db3cfbd2ba51))
* **codegen:** x86-64 locals that cross no call live in r8, rsi and rdi ([6fc584d](https://github.com/hasirciogluhq/xlc/commit/6fc584d5ae7e244cc42e6c55fa9cd7572335058d))
* **codegen:** x86-64 selects a sum with lea and cmov, and two locals with one test ([258ddc9](https://github.com/hasirciogluhq/xlc/commit/258ddc97637b724618f998b19d2069fcad47b70e))
* **codegen:** x86-64 uses register locals in place, folds addresses and computes in the destination register ([fe64f1b](https://github.com/hasirciogluhq/xlc/commit/fe64f1b38479086bb1194934fae98fd922581d50))
* **mir:** && and || in a condition branch straight to the sides ([8ec0ee9](https://github.com/hasirciogluhq/xlc/commit/8ec0ee961c910d444c4486300087b2a60738d417))
* **mir:** a 64-bit division by a constant is a high multiply and a shift ([40b8059](https://github.com/hasirciogluhq/xlc/commit/40b8059c59602c96c05c062b884bb2146f1198d8))
* **mir:** a const of one literal is read as the literal, index constants stay in their loop, and two arms meet before a loop header ([34092bf](https://github.com/hasirciogluhq/xlc/commit/34092bfd7ff5685f36b43dee113f857fd7e8562e))
* **mir:** a loop tests at its bottom, one jump per iteration ([95db64e](https://github.com/hasirciogluhq/xlc/commit/95db64e372c027772f05f1e854bd61dd8f59a027))
* **mir:** bce decides the branches its facts prove, in every body with two unsigned guards ([a9073c3](https://github.com/hasirciogluhq/xlc/commit/a9073c3691e7947fbaa27c1b93d6014dbed7fe06))
* **mir:** bce proves masks, remainders, shifts, sums and repeated accesses, and a checked access keeps its place before later ones ([e20c1ac](https://github.com/hasirciogluhq/xlc/commit/e20c1ac61ed1b38666ac13b7a7742a13daff888d))
* **mir:** bce reads a negated comparison, so a requires clause removes the bounds check ([701a63c](https://github.com/hasirciogluhq/xlc/commit/701a63c5fac9c4e342cd661e39bea754b0a9bbdb))
* **mir:** bounds checks leave the loop at -O3, and bce proves differences and loops that count down ([a12bb18](https://github.com/hasirciogluhq/xlc/commit/a12bb18d3d66dc247474c61503a754499de9320e))
* **mir:** gvn forwards loads and stores across blocks, a write through a pointer leaves the pointer stable, and calls that never return end their block ([9a91d17](https://github.com/hasirciogluhq/xlc/commit/9a91d1798d88014caa0b6961f6d2e2685702c120))
* **mir:** licm loads once what a loop reads and never writes, and runs again behind the first test of a loop ([34d60c3](https://github.com/hasirciogluhq/xlc/commit/34d60c35064d4810378c32185e15920d77fb8289))
* **mir:** loads leave loops whose stores go elsewhere, calls that write no memory keep what is known, and dead counters go ([d03b17c](https://github.com/hasirciogluhq/xlc/commit/d03b17c61926adb217328d79f006be41b7a63ab1))
* **mir:** put the blocks of one path together, so inlined code needs no jump there and back ([74912a4](https://github.com/hasirciogluhq/xlc/commit/74912a484f27bdc7cd82fac02a031d44f8863c60))
* **mir:** the inliner weighs constant arguments and loops, copies guards before calls, and self tail calls are loops ([c450d2b](https://github.com/hasirciogluhq/xlc/commit/c450d2b0f4d22e680227d3442858f9d368872434))
* **mir:** vectors for loops and for neighbours in memory, unrolled small loops, and fewer induction variables ([312652e](https://github.com/hasirciogluhq/xlc/commit/312652e847fd93b16b64fd1930a4f9e7f4b755e4))
* passes and selectors reuse and move their tables instead of copying them ([a2ec395](https://github.com/hasirciogluhq/xlc/commit/a2ec3956d6a479985252672d38c4e4f3d76e6ff5))
* **sema:** threads make instances and find names without stopping each other ([7f4acf7](https://github.com/hasirciogluhq/xlc/commit/7f4acf73a191a83c58bcd37f554681e4fdb11ff4))
* **util:** own SHA-256 for the code signature, and own tables in gvn, the inliner, lowering and the Mach-O linker ([36a735b](https://github.com/hasirciogluhq/xlc/commit/36a735b2a1f7435bde452900586fb14121af61e3))

## [1.0.0-rc.18](https://github.com/hasirciogluhq/xlc/compare/v1.0.0-rc.17...v1.0.0-rc.18) (2026-12-21)


### Features

* **action:** actions/build, a composite action that builds xlang projects with xlc on Linux, macOS and Windows ([592b637](https://github.com/hasirciogluhq/xlc/commit/592b637a800c4bbf77a1a859729d0e58b5074a0a))
* **attributes:** [@derive](https://github.com/derive), field attributes in the description, []str arguments and --dump-expanded ([9e859ab](https://github.com/hasirciogluhq/xlc/commit/9e859ab197815ef9fe5d6fbad505533974a12d30))
* **cli:** --incremental writes each object under a scratch name and renames it; a manifest lists the objects of a build ([458df6e](https://github.com/hasirciogluhq/xlc/commit/458df6ea6df26fb6e10ac74c74fe0b4397191ab9))
* **cli:** -j N (--jobs N) sets the thread count, in place of --threads ([fd1aeea](https://github.com/hasirciogluhq/xlc/commit/fd1aeea0f6064160f00d49f97c33fdb135bf5cf3))
* **lang:** language editions, --edition NAME and --edition ROOT=NAME ([6f550a5](https://github.com/hasirciogluhq/xlc/commit/6f550a562c58ff5b1c63b3b43958c3367701303e))
* **lower:** class invariant members, tested on the return of each method but drop ([ddb446f](https://github.com/hasirciogluhq/xlc/commit/ddb446fc1c38d067a84beef6529c33175c3fb784))
* **lower:** forall/exists over integer ranges and ghost fn, callable only from clauses ([8a6c42e](https://github.com/hasirciogluhq/xlc/commit/8a6c42e0e66c2231d5baf16c761f77ab49e501e6))
* **lower:** loop invariant and decreases clauses, tested at each loop head ([98f9a53](https://github.com/hasirciogluhq/xlc/commit/98f9a53b22e52f24b85078912eab6b807acd56f2))
* **lower:** old(e) in ensures clauses, the value of e on entry ([8b09f33](https://github.com/hasirciogluhq/xlc/commit/8b09f33e8bf86af803fe3a3088360f5e0e53774d))
* **lower:** requires and ensures clauses, tested at run time; --contracts check|off ([00ad24b](https://github.com/hasirciogluhq/xlc/commit/00ad24b0b79b9109beea80e20ff4d0c7c33ca27a))
* **session:** inline [@test](https://github.com/test) functions and xlc --test ([f84a8fd](https://github.com/hasirciogluhq/xlc/commit/f84a8fd9b4d111f6fb5dfb926b44ea25ee108236))


### Bug Fixes

* **driver:** retry over an output another process holds on Windows ([31a1dee](https://github.com/hasirciogluhq/xlc/commit/31a1dee19631a425a06881abcdf84e2435507553))
* **lower:** the epoch of the expression type memo is per scope stack, not one unlocked global ([8d7564e](https://github.com/hasirciogluhq/xlc/commit/8d7564e17339c93ba52b90edf51e85451138dcf0))
* **session:** bind the imports that attribute-generated source adds ([971028f](https://github.com/hasirciogluhq/xlc/commit/971028f8c2e2b4e18a1627c7b6e480e918d4635e))
* **session:** one site per test file and a numbered test init per module ([e15b302](https://github.com/hasirciogluhq/xlc/commit/e15b302d6b8f7a54600c7e8caf3ac752e40d2410))


### Performance

* **codegen:** keep only the locals a landing pad names in memory, not the whole body ([5c2cdd5](https://github.com/hasirciogluhq/xlc/commit/5c2cdd51a072ecf1c77f5070a7a67b669a7e5cd4))
* **codegen:** the object writers copy a section in one append; the prune finds names by hash ([e65cf95](https://github.com/hasirciogluhq/xlc/commit/e65cf9597f5ae05b97d1aa5491e6ac4d6048afc7))
* **lower:** copy the arenas of the HIR fragments on -j threads ([c3ff1f5](https://github.com/hasirciogluhq/xlc/commit/c3ff1f5d7d5310a99a26de18f0973432847f6b96))
* **lower:** keep the type of each expression while its context stays the same ([461a3fb](https://github.com/hasirciogluhq/xlc/commit/461a3fbe0892d10905c83f0782e1884b6f25a5c2))
* **lower:** lower the modules' bodies to HIR on -j threads ([a91500e](https://github.com/hasirciogluhq/xlc/commit/a91500e67b88136a9dadc2e18ca9bfee06ee0035))
* **lower:** lower the pending generic instances in parallel rounds ([1f513ff](https://github.com/hasirciogluhq/xlc/commit/1f513ff70fd7dc144a70c78a93eed05f893ee5a0))
* **lower:** the HIR texts go to a bump arena, not a heap block each ([ce9b490](https://github.com/hasirciogluhq/xlc/commit/ce9b49081e5567945f302c8776723953c7bd9449))
* **mir:** build the MIR bodies and run the analyses on several threads; the Sym table in 64 locked shards ([b4dcc83](https://github.com/hasirciogluhq/xlc/commit/b4dcc834d5f7cb5f998b7104139f8f9487ca5945))
* **opt:** fill use counts and fact states with memset and memcpy ([0555ed4](https://github.com/hasirciogluhq/xlc/commit/0555ed40223ee1032bacc3d84cf25310b9d3082b))
* **opt:** the inliner runs a level of the call graph on several threads; bodies found by name without a String each ([84a13f1](https://github.com/hasirciogluhq/xlc/commit/84a13f191c0b16cf45a0e0f334ab7a9a2847d9e2))
* **sema:** a type resolved outside a generic body is kept per index and resolved once ([35cc49a](https://github.com/hasirciogluhq/xlc/commit/35cc49afe6443cee7c8066b1b40a2b02c1b93a66))
* **sema:** adopt copies a settled type once per source ([55668c2](https://github.com/hasirciogluhq/xlc/commit/55668c29224edc0940d739123cf217ccf44bcb7f))
* **sema:** an item knows its instance index, no scan of the instances ([d49073b](https://github.com/hasirciogluhq/xlc/commit/d49073b0878c6464771da93f024716d45cef9412))
* **util:** cut small blocks from 64 KiB chunks, one heap lock per chunk ([4af6556](https://github.com/hasirciogluhq/xlc/commit/4af6556ce3cddb3a5bf03da6aa3075b9a03b0bec))
