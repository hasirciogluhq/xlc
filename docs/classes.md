# Static functions and base constructors

## Static functions

```
class Box<T> {
    value: T
    fn init(self, value: T) { self.value = value }
    static fn of(value: T) -> Box<T> { return Box<T>(value) }
}

impl Point { static fn origin() -> Point { return Point { x: 0, y: 0 } } }

local b = Box<i64>.of(3)
local p = Point.origin()
```

- `static fn` is written in the body of a class or in an inherent `impl T { }` of a struct, a class or
  an enum. It has no `self`. `static` is an ordinary name everywhere else.
- It is called on the type: `T.name(args)`, also through a namespace import (`m.T.name(args)`), an
  alias, a type parameter, or a derived class. A call on a value is E0706. `T.name` without a call is
  a function value.
- The compiler makes it the module-level function `T.name`, generic over the type parameters of `T`
  and then its own. So it can be overloaded, and its type arguments are inferred: `Box.of(3)` is a
  `Box<i32>`.
- The type arguments of the head bind the type parameters of `T`; the ones of the call follow them:
  `Box<u8>.pair<i64>(1, 2)`. What is not written is inferred.
- A generic `impl` with a static function MUST name the type parameters in the order of the type:
  `impl<A, B> Pair<A, B>`.
- One name MUST NOT be both a static function and a method of a type (E0405).
- A method of an inherent `impl` that is not static MUST take `self`.

## Base constructors

```
class Rect : Shape {
    w: i32
    fn init(self, w: i32) {
        super.init("rect", 4)
        self.w = w
    }
}
```

- `super.init(args)` calls the `init` of the nearest base class that declares one, chosen by the
  arguments.
- It MUST be the first statement of an `init` (E0722). The arguments cannot depend on work done in the
  body; compute them in the call, or in a static function.
- An `init` without it runs the base `init` that takes no arguments. When every base `init` takes
  arguments, `super.init` is required (E0722), and a derived class without an `init` is refused.
- `self.f = v` in an `init` drops no old value when the class declares `f` itself. For a field of a base
  class it drops the value the base `init` stored.
- `super` has no other use.
