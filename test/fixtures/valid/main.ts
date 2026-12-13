interface User {
  name: string;
  age: number;
}

const user: User = { name: "Ada", age: 37 };
console.log(user.name);

function describe(name: string, age: number): string {
  return name + ": " + age;
}

const fields: [name: string, age: number] = [user.name, user.age];
console.log(describe(...fields));
