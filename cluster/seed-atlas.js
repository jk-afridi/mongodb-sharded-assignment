// Seed for the DEPLOYED copy only (MongoDB Atlas free tier, which is not sharded).
// The local sharded cluster uses seed-students.js instead.
const col = db.getSiblingDB("UniversityDB").students;
if (col.countDocuments() === 0) {
  const docs = [];
  for (let i = 1; i <= 1000; i++) {
    docs.push({ studentId: i, name: "Student " + i, department: i % 2 === 0 ? "CS" : "SE",
      semester: (i % 8) + 1, email: "student" + i + "@example.edu",
      cgpa: Number((2 + Math.random() * 2).toFixed(2)) });
  }
  col.insertMany(docs);
}
col.createIndex({ studentId: 1 }, { unique: true });
print("students: " + col.countDocuments());
