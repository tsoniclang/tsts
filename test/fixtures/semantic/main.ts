const count: number = "wrong";
const missing = absentName;
function add(left: number, right: number): number {
  return left + right;
}
add(1);
console.log(count, missing);

const operands: [left: number, right: string] = [1, "two"];
add(...operands);

interface Entry<Value> {
  value: Value;
}

interface NamedEntry<Value> extends Entry<Value> {
  name: string;
}

declare const record: NamedEntry<string>;
const ok: string = record.value;
const wrong: number = record.value;
record.unlisted;
