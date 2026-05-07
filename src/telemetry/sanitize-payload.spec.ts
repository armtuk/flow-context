import {sanitizePayload} from "./Telemetry"

describe("sanitizePayload", () => {
  it("should sanitize a simple object with a method", () => {
    class Foo {
      bar = "a"
      baz = "b"
      foo = () => "foo"
    }

    const r = sanitizePayload(new Foo())
    expect(r).toStrictEqual([{bar: "a", baz: "b"}, false])
  })


  it("should sanitize a complex object and output all levels", () => {
    const payload = {
      "a": 1,
      "b": {
        "c": 2,
        "d": {
          "e": "a value",
          "f": "another value"
        }
      }
    }

    const r = sanitizePayload(payload)
    expect(r).toStrictEqual([payload, false])
  })
})