# Constraints on type parameters

A type parameter MAY name the interfaces its argument must implement, or the signature it is
called with, and an interface MAY be implemented for a built-in type. Together they let a generic container state what its key needs:

```
interface Hash { fn hash(self, seed: u64) -> u64 }

impl Hash for i32 { fn hash(self, seed: u64) -> u64 { return seed ^ *self as u32 as u64 } }

class Table<K: Hash, V> { ... }
fn find<K: Hash + Same<K>>(keys: *Vec<K>, k: K) -> i64 { ... }
```

## Form

- `<T: A>`, `<T: A + B>`, `<T: Conv<U>, U>`. A constraint names an interface, with all its type
  arguments; they MAY name the parameters of the same list. Anything else is E0706, except:
- `<F: fn(A) -> R>`: `F` is a function or a closure of that signature (see below).
- It is allowed on `fn`, `struct`, `class`, `enum`, `interface`, a method with its own parameters
  and `impl`. A type alias has none (E0724): the aliased type checks its own arguments.
- There is no `where` clause and no negative constraint.

## Meaning

- A constraint is checked where the parameter gets its argument, by a written type argument or by
  inference. An argument without the `impl` is E0504 at that place, and the body of the instance
  is not lowered, so no error from inside the generic follows it.
- The generic body is not checked against its constraints. Generics are monomorphized and the
  body is checked per instance, as before; it MAY use an operation no constraint names. This is
  the rule of C++ concepts, not of Rust traits. A constraint is a promise to the caller about the
  error it gets, so adding one never breaks a body.
- A type meets `I` when the program has `impl I for` it, in any module, or when it is the
  interface `I` itself. A pointer does not meet what its pointee meets.
- `impl<T: A> I for G<T>` is an impl of `G<X>` only when `X` implements `A`. For any other `X`,
  `G<X>` does not implement `I`, which is no error by itself.
- The constraints of `impl<T: A> G<T> { ... }` are those of its methods: a call is E0504 when they
  are not met, and `G<X>` stays a usable type.
- An overload whose constraints the arguments do not meet is no candidate. Constraints do not
  rank candidates: two overloads that differ only in them are ambiguous (E0403).

## Functions and closures

`<F: fn(*T) -> U>` takes a named function, a `fn(...)` pointer, or a closure, with captures or
without. Each closure is a type of its own, so the call in the body is direct:

```
fn map<F: fn(*T) -> U, U>(self: *Option<T>, f: F) -> Option<U> { ... f(&v) ... }

o.map(|v| *v * n)    // v: *i32 from T, U = i32 from the body, n captured
```

- A closure argument is typed after the other arguments. The type of a parameter it leaves out
  comes from the `fn(...)` type of its place: the type of the parameter itself (`f: fn(T) -> U`,
  a pointer, so no captures: E0773) or the constraint of its type parameter. Type parameters the
  other arguments bound are in place by then. Closures are typed left to right, so the result of
  one MAY be the parameter of the next (`fn chain<A, B, C, F: fn(A) -> B, G: fn(B) -> C>`).
- The result binds the type parameters still unbound (`U`). When they are all bound, the body
  converts to the result type.
- A bare `<F>` says nothing about the parameters: an untyped closure there is E0770. The use of
  `f` in the generic body is not searched for them.
- The signature MUST be the same: there is no conversion of parameters or result (E0504). A
  struct with an `fn ()` operator does not meet a `fn(...)` constraint; a bare `F` takes it.
- The name of an overloaded function takes the overload with the signature.
- An overloaded callee is weighed by the types of its arguments, which an untyped closure does
  not have: the one overload with that number of arguments is taken. With several, the closure
  MUST write its types.
- The type arguments written on a method call bind its last type parameters, so `U` SHOULD come
  after `F`: `o.map<i64>(|v| *v)`.

## Targets of an impl

`impl I for T` takes a struct, a class, an enum (with payloads or not), an integer, a float,
`bool` and `str`. `self` is a pointer to the value, `*i32`, so the body reads `*self`. A type and
an interface have one impl in the program (E0731); an alias is the type it names. A pointer, a
slice, an array, a tuple and a function type have none (E0706). A built-in type has no inherent
methods: `impl i32 { ... }` is a syntax error.

## Where it is

- src/lang/parser/parser.xl `parseGenericParams`; `XDecl.boundsFirst` and the fields beside it.
- src/sema/subst.xl `substituteBounds`: an instance carries its constraints with the arguments in
  place. src/sema/checks.xl `checkBoundNames`: the names, at the declaration.
- src/lower/generics.xl `inferArgs`: closures and `fn(...)` constraints. src/lower/closure.xl
  `ClosureContext`: what the place of a closure says.
- src/lower/bounds.xl: the check. src/lower/instances.xl, generics.xl and impl_copies.xl ask it.
- src/lower/methods.xl `canImplement`: the targets of an impl.
- test/unit/constraints.test.xl, impl_builtin.test.xl, closure_infer.test.xl and the diag programs of the same names.
