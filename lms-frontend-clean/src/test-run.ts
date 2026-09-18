import axios from 'axios';
import { summarizeEmployee } from './data/employees';
import { courseCompletion, enrollmentFunnel, statusSplit, departmentPerformance, progressBuckets, overdueByCourse, topAtRisk } from './data/analytics';

const BACKEND_URL = 'http://localhost:8081';

async function test() {
  console.log("Logging in...");
  const loginRes = await axios.post(`${BACKEND_URL}/auth/login`, {
    email: 'hr@company.com',
    password: 'password'
  });
  const token = loginRes.data.accessToken;
  const headers = { Authorization: `Bearer ${token}` };

  console.log("Fetching /employees...");
  const employeesRes = await axios.get(`${BACKEND_URL}/employees`, { headers });
  const employees = employeesRes.data;

  console.log("Fetching /courses...");
  const coursesRes = await axios.get(`${BACKEND_URL}/courses`, { headers });
  const courses = coursesRes.data;

  console.log("Fetching /analytics/velocity...");
  const velocityRes = await axios.get(`${BACKEND_URL}/analytics/velocity`, { headers });
  const velocity = velocityRes.data;

  console.log("Fetching /analytics/quiz-stats...");
  const quizStatsRes = await axios.get(`${BACKEND_URL}/analytics/quiz-stats`, { headers });
  const quizStats = quizStatsRes.data;

  console.log("Mock data fetched successfully!");
  console.log(`Employees: ${employees.length}, Courses: ${courses.length}`);

  console.log("Running summarizeEmployee mapping...");
  const summaries = employees.map((e: any) => summarizeEmployee(e, courses));
  console.log("summaries size:", summaries.length);

  console.log("Deriving departments...");
  const departments = Array.from(new Set(employees.map((e: any) => e.department))).sort();
  console.log("departments:", departments);

  console.log("Deriving completion analytics...");
  const completion = courseCompletion(summaries);
  console.log("completion:", completion.length);

  console.log("Deriving funnel analytics...");
  const funnel = enrollmentFunnel(summaries);
  console.log("funnel:", funnel.length);

  console.log("Deriving status analytics...");
  const status = statusSplit(summaries);
  console.log("status:", status);

  console.log("Deriving department performance...");
  const depts = departmentPerformance(summaries);
  console.log("depts:", depts.length);

  console.log("Deriving progress buckets...");
  const buckets = progressBuckets(summaries);
  console.log("buckets:", buckets);

  console.log("Deriving overdue analytics...");
  const overdue = overdueByCourse(summaries);
  console.log("overdue:", overdue.length);

  console.log("Deriving top at risk...");
  const atRisk = topAtRisk(summaries);
  console.log("atRisk size:", atRisk.length);

  console.log("SUCCESS! All data mapping and derivation completed without errors.");
}

test().catch(err => {
  console.error("DIAGNOSTIC FAILURE:", err.message);
  if (err.response) {
    console.error("Response data:", err.response.data);
  } else {
    console.error(err);
  }
});
