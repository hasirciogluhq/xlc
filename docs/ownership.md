# Values that need drop

A type **needs drop** when a value of it has work to do at the end of its life:

- a class with a `drop` method, a base class that needs drop, or a field that needs drop;
- a struct, a tuple or an array with a part that needs drop;
- a payload enum with a payload that needs drop.

```
struct User { name: String
    tags: [String; 2] }
```

## Owner

- The owner is a local, a parameter, or the value the part belongs to. The owner drops the value
  once, on every path out of its scope.
- A struct or a tuple drops its parts newest first, and an array drops its last element first. A
  struct has no `drop` of its own; use a class for that.
- A global is never dropped, so its type MUST NOT need drop: E0758 for a payload enum, E0721 for
  any other type.

## Move

- Using a local or a parameter as a value moves it: the new place owns the value, and the old one
  drops nothing.
- A part MUST NOT be moved out of its owner (E0720). Take its address, or `clone()` it.
- A `case` that binds a droppable value of a local or a parameter moves the whole local, on that path
  only. A later use of it is E0780. `switch *p` and `switch x.f` lend the payload and move nothing.
- A `return`, `break` or `continue` out of a `try` leaves it before the cleanups around it run: their
  panic does not come back to its `catch`.
- `x.f = v` and `a[i] = v` compute `v`, drop the old value, then store. The place is evaluated once.
- `[v; N]` copies one value, so `v` MUST NOT need drop (E0721). Write each element, or declare the
  local without a value and assign the elements.

## Values not given

- `local a: [T; N]` without a value, and a field that a literal or `init` does not name, hold zero
  bytes. They are owned and dropped like any other value, so a `drop` method MUST accept zero bytes.
- W0779 reports a field whose class has an `init` when the `init` of the object does not name it. It is
  silent when that class's own `init()` stores only zeros, when `self` is handed on, and for a field
  whose type is a type parameter.
- A local declared without a value owns nothing until it is used. `t = v` stores the first value and
  drops nothing. Any other use (`&t`, `t.f = v`, a method call, a capture in a closure) makes `t` own
  its zero bytes from the start of that statement, so what is stored through it is dropped.

## Temporaries

- `make().f`, `make()[i]` and `make().f.method()` read a part of a temporary. The temporary lives
  until the enclosing block ends, and is dropped there.
- `for x in make()` keeps the array until the loop ends.
- An operand of a call or a literal is owned until every operand is there. In `f(make(), g())` a panic of
  `g` drops the value of `make()`, and a local that was moved in.
- When `init` panics, the fields it has stored are dropped, newest first, then the base part if the `init`
  of the base is done, with the `drop` of the base. The `drop` of the class itself does not run. This
  holds for a local, a field and a `new`. The memory of the unfinished object of a `new` leaks, with the
  fields of `new T { ... }` stored in it so far.

## Lent views

A type lends a view of itself with the operator `&` of one operand:

```
class Name {
    text: String
    fn &(self) -> str { return self.text.asStr() }
}
fn &(b: *Bytes) -> []u8 { return b.data[..] }    // beside a type, or in its `impl`

size(&name)    &name == "x"    local s: str = &name    c ? &name : "none"
```

- Where a `str` or a slice is expected, a pointer to such a type is the call of that operator: `&name`,
  and a `p: *Name` too. This holds for arguments, `return`, typed locals, assignments, fields, payloads,
  elements, each branch of `c ? a : b`, `as`, and one side of a comparison when the other is the view.
- Everywhere else `&x` is the address. `&a == &b` compares two addresses. `p.len` and `p[i]` do not
  lend.
- It is one step: a value, a `**Name` and a view of another type do not fit. Lending binds no type
  parameter.
- An overload that takes the arguments as they are wins. Only when there is none, the one that lends the
  fewest arguments is taken; a tie is E0403.
- The operand is a pointer and the result `str`, `[]T` or `[]mut T` (E0768).
- The view points into the operand, whatever the operator does, and MUST NOT outlive it (E0767): it is
  not returned from the function of a local or a temporary, not stored in a global, and not assigned
  to a variable of an outer block. Not followed: a pointer kept in a variable first (`p := &name`, then
  `s = p` in an outer block), and a view that a method returns (`asStr()`).

`src/lower/lend.xl` rewrites the pointer into the call.

## Addresses of locals

The address of a local MUST NOT outlive the local (E0767, `src/analysis/escapes.xl`):

- It is not returned and not stored in a global.
- A pointer to a local that needs drop is not used after the local was dropped at the end of its block: not
  read or written through, and not given to a call. A local whose type needs no drop stays readable until
  the function returns. Not followed: a pointer in an array or in a value that holds two such addresses,
  and one that memory changed by a call may have replaced.
- A call that stores the address or the view of a local through another argument (`list.push(&name)`) is
  refused when that memory belongs to the caller or to a global. When it belongs to a local, that local
  MUST NOT leave the function. Not followed: a store that a later statement or call may undo, a callee
  that is virtual, an interface method or not known, and a parameter that the callee first puts into a
  local struct.

The drop functions are built by `src/lower/own.xl` (`ensureGlue`).
