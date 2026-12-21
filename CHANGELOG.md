# Changelog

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
