# String literals and constants

## String literals

```
const SQL = """
    select name
      from users
    """
const DIR = r"C:\new\table"
const TAG = r#"<a href="x">"#
```

- `"text"` is one line with the escapes `\n \t \r \0 \\ \" \' \xHH`.
- `"""` starts a text of several lines. The text starts on the next line and ends before the line that
  starts with the closing `"""`. The blanks before the closing `"""` are the margin: they are taken off
  every line, and a line that has less is E0001. A line of blanks only MAY have less. Lines are joined with
  `\n`, also in a file with CR LF, and the last line has no `\n`. Escapes are read; `\"""` writes the quotes
  at the start of a line.
- `r"text"` is raw: the bytes as written, no escapes. `r#"text"#`, with any number of `#`, ends at a `"` with
  as many `#`, so the text may hold quotes. `r"""` and `r#"""` are the raw forms of several lines.
- `r` directly before a `"`, or before `#` and a `"`, starts a raw string. Everywhere else it is a name.

## Constants

```
const HOST = "example.com"
const URL = "https://" + HOST + "/api"
const N = 3
const TABLE: [i32; N * 2] = [N; N * 2]
```

- The initializer of a `const` or a global MAY name other `const`s, before or after it and of other modules. A
  `const` that depends on itself, or on a variable, is E0715.
- `+` joins two strings in such an initializer and in a `define`. Elsewhere `str` has no `+`
  (E0709).
- A module `const` without a type stands for its value. An integer takes the type of its use, like a
  literal: `const N = 3` fits an `i32`, a `u8` and an `f64`. A `const` with a type has that type.
- The arithmetic has the types of the operands. When a step overflows and the initializer names a `const`,
  it is E0707.
