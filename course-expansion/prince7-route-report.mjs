import {fixtureReport} from './prince7-routes.mjs'
// From the package root: node course-expansion/prince7-route-report.mjs
process.stdout.write(JSON.stringify(fixtureReport(),null,2)+'\n')
