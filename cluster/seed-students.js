// Shards UniversityDB.students on a hashed studentId and loads 1,000 students.
const udb = db.getSiblingDB("UniversityDB");

sh.enableSharding("UniversityDB");
sh.shardCollection("UniversityDB.students", { studentId: "hashed" });

if (udb.students.countDocuments() === 0) {
  const docs = [];
  for (let i = 1; i <= 1000; i++) {
    docs.push({
      studentId: i,
      name: "Student " + i,
      department: i % 2 === 0 ? "CS" : "SE",
      semester: (i % 8) + 1,
      email: "student" + i + "@example.edu",
      cgpa: Number((2 + Math.random() * 2).toFixed(2))
    });
  }
  udb.students.insertMany(docs);
  print("Inserted " + docs.length + " students");
} else {
  print("Collection already has " + udb.students.countDocuments() + " documents; not inserting again");
}

sh.status();
udb.students.getShardDistribution();
