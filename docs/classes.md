# Default values, static functions and base constructors

## Default values of parameters

```
fn open(path: str, mode: i32 = READ, limit: usize = 1 << 20) -> i32 { ... }

open("a")    open("a", WRITE)    open("a", WRITE, 0)
```

- A call MAY leave out the last arguments whose parameters have a default value. It is as if the value
  were written there. Any other count of arguments is E0710.
- The value is a constant (docs/constants.md) that the type holds unchanged, or `nil` for a pointer or a
  `fn(...)`. It is evaluated in the module that declares the function: a caller needs no import for it.
- Only the last parameters have one (E0769). A parameter pack counts as one without.
- Functions, `export(c)` and `declare fn`, methods, `init`, static functions and methods of an inherent
  `impl` MAY have them. Closures, operators, interfaces and their `impl`s MUST NOT, nor a
  parameter whose type names a type parameter (E0769).
- An `override` has the default values of the method it replaces and MUST NOT write its own. The class of
  the object makes no difference.
- The type of a function has every parameter: a call through a function value leaves out none.
- An overload that takes the arguments as written wins, also by lending a view (docs/ownership.md). Only
  when there is none, the ones that fill in default values are weighed by the arguments given; a tie
  is E0403.
- A base `init` that runs without `super.init` still needs one without parameters.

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
- A generic method MUST be the only method of its name in the class and its `impl` blocks (E0405).
- A method of an inherent `impl` that is not static MUST take `self`.

## Base classes

- A base is written `Name` or `module.Name`. It MAY be an alias, also of an alias, of another
  module or of a generic class (`type IntCell = Cell<i32>`). All name the same base. It takes no type
  arguments where it is written. A base that is unknown or no class is an error.
- One place of the compiler resolves it (src/sema/base.xl).
- The fields of the base come first; the own fields lie behind them and behind the vptr
  (src/util/classlayout.xl has the rules and their proof).
- The vptr stands at offset 0. A class with a virtual method MUST NOT derive from a class that has
  fields and no virtual method (E0804). A base without fields is fine.
- No pointer to a derived class converts to one to its base without `as`.
- An operator a derived class writes itself, in its body, in an `impl` or as a function that takes
  it, comes before one in the body of a base class. An operator of an `impl` of a base class is not
  inherited.

## Inherited impl methods

```
class Shape { sides: i32 }
impl Shape { fn count(self: *Shape) -> i32 { return self.sides } }
impl Show for Shape { fn show(self) -> str { return "shape" } }
class Rect : Shape { }

rect.count()           // the method of `impl Shape`
local s: Show = rect   // the impl of `Show` for `Shape`
```

- A class inherits the methods of the `impl` blocks of its base classes, inherent and of an interface,
  as it inherits the methods of their bodies. It also converts to the interfaces its base classes
  implement and meets a constraint that names one.
- The nearest class that has the name wins. In one class an inherent method wins over one of an interface
  impl. A virtual method is always called through the vtable.
- An `impl` of the class itself replaces the inherited one of the same interface. A method the interface
  calls is not virtual: the interface value of a derived object uses the impl of the nearest class.
- An inherited method that takes `self` by value gets the base part. When the derived class needs drop
  this is E0781; write `self: *Shape`.
- In overload choice an interface the class implements itself is closer than one only a base class
  implements.
- The signature of an `impl` method is resolved in the module that declares it, also when it is generic.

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
