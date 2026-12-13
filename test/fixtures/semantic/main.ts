const count: number = "wrong";
const missing = absentName;
function add(left: number, right: number): number {
  return left + right;
}
add(1);
console.log(count, missing);

const operands: [left: number, right: string] = [1, "two"];
add(...operands);
