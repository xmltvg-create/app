#!/usr/bin/env python3
"""
Backend API Testing for Circuit Route Optimizer
Tests all backend endpoints with authentication and error handling
"""

import requests
import json
import sys
from datetime import datetime

# Backend URL from frontend .env
BACKEND_URL = "https://waypoint-master-2.preview.emergentagent.com/api"
TEST_SESSION_TOKEN = "test_session_123"

class Colors:
    GREEN = '\033[92m'
    RED = '\033[91m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

def log_test(test_name, status, details=""):
    color = Colors.GREEN if status == "PASS" else Colors.RED if status == "FAIL" else Colors.YELLOW
    print(f"{color}[{status}]{Colors.ENDC} {test_name}")
    if details:
        print(f"    {details}")

def test_health_check():
    """Test basic health check endpoint"""
    try:
        response = requests.get(f"{BACKEND_URL}/health", timeout=10)
        if response.status_code == 200:
            data = response.json()
            if data.get("status") == "healthy":
                log_test("Health Check", "PASS", f"Response: {data}")
                return True
            else:
                log_test("Health Check", "FAIL", f"Unexpected response: {data}")
                return False
        else:
            log_test("Health Check", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
    except Exception as e:
        log_test("Health Check", "FAIL", f"Exception: {str(e)}")
        return False

def test_auth_me():
    """Test authenticated user endpoint"""
    try:
        headers = {"Authorization": f"Bearer {TEST_SESSION_TOKEN}"}
        response = requests.get(f"{BACKEND_URL}/auth/me", headers=headers, timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if data.get("user_id") == "user_test123" and data.get("email") == "test@example.com":
                log_test("Auth /me endpoint", "PASS", f"User data: {data}")
                return True
            else:
                log_test("Auth /me endpoint", "FAIL", f"Unexpected user data: {data}")
                return False
        else:
            log_test("Auth /me endpoint", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
    except Exception as e:
        log_test("Auth /me endpoint", "FAIL", f"Exception: {str(e)}")
        return False

def test_unauthenticated_access():
    """Test that unauthenticated requests are rejected"""
    try:
        response = requests.get(f"{BACKEND_URL}/stops", timeout=10)
        
        if response.status_code == 401:
            log_test("Unauthenticated access rejection", "PASS", "Correctly returned 401")
            return True
        else:
            log_test("Unauthenticated access rejection", "FAIL", f"Expected 401, got {response.status_code}")
            return False
    except Exception as e:
        log_test("Unauthenticated access rejection", "FAIL", f"Exception: {str(e)}")
        return False

def test_stops_crud():
    """Test complete CRUD operations for stops"""
    headers = {"Authorization": f"Bearer {TEST_SESSION_TOKEN}", "Content-Type": "application/json"}
    created_stop_ids = []
    
    try:
        # Test 1: Create first stop
        stop1_data = {
            "address": "Times Square, New York",
            "name": "Stop 1",
            "latitude": 40.7580,
            "longitude": -73.9855,
            "priority": "high",
            "time_window": {"start": "09:00", "end": "12:00"}
        }
        
        response = requests.post(f"{BACKEND_URL}/stops", 
                               headers=headers, 
                               json=stop1_data, 
                               timeout=10)
        
        if response.status_code == 200:
            stop1 = response.json()
            created_stop_ids.append(stop1["id"])
            log_test("Create Stop 1", "PASS", f"Created stop with ID: {stop1['id']}")
        else:
            log_test("Create Stop 1", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Test 2: Create second stop
        stop2_data = {
            "address": "Central Park, New York",
            "name": "Stop 2", 
            "latitude": 40.7829,
            "longitude": -73.9654,
            "priority": "medium"
        }
        
        response = requests.post(f"{BACKEND_URL}/stops",
                               headers=headers,
                               json=stop2_data,
                               timeout=10)
        
        if response.status_code == 200:
            stop2 = response.json()
            created_stop_ids.append(stop2["id"])
            log_test("Create Stop 2", "PASS", f"Created stop with ID: {stop2['id']}")
        else:
            log_test("Create Stop 2", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Test 3: Create third stop
        stop3_data = {
            "address": "Empire State Building, New York",
            "name": "Stop 3",
            "latitude": 40.7484,
            "longitude": -73.9857,
            "priority": "low"
        }
        
        response = requests.post(f"{BACKEND_URL}/stops",
                               headers=headers,
                               json=stop3_data,
                               timeout=10)
        
        if response.status_code == 200:
            stop3 = response.json()
            created_stop_ids.append(stop3["id"])
            log_test("Create Stop 3", "PASS", f"Created stop with ID: {stop3['id']}")
        else:
            log_test("Create Stop 3", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Test 4: Get all stops
        response = requests.get(f"{BACKEND_URL}/stops", headers=headers, timeout=10)
        
        if response.status_code == 200:
            stops = response.json()
            if len(stops) >= 3:
                log_test("Get all stops", "PASS", f"Retrieved {len(stops)} stops")
            else:
                log_test("Get all stops", "FAIL", f"Expected at least 3 stops, got {len(stops)}")
                return False
        else:
            log_test("Get all stops", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Test 5: Update a stop's priority
        if created_stop_ids:
            update_data = {"priority": "high"}
            response = requests.put(f"{BACKEND_URL}/stops/{created_stop_ids[0]}",
                                  headers=headers,
                                  json=update_data,
                                  timeout=10)
            
            if response.status_code == 200:
                updated_stop = response.json()
                if updated_stop["priority"] == "high":
                    log_test("Update stop priority", "PASS", f"Updated priority to high")
                else:
                    log_test("Update stop priority", "FAIL", f"Priority not updated correctly")
                    return False
            else:
                log_test("Update stop priority", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
                return False
        
        # Test 6: Reorder stops
        reorder_data = {"stop_ids": created_stop_ids}
        response = requests.post(f"{BACKEND_URL}/stops/reorder",
                               headers=headers,
                               json=reorder_data,
                               timeout=10)
        
        if response.status_code == 200:
            log_test("Reorder stops", "PASS", "Successfully reordered stops")
        else:
            log_test("Reorder stops", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Test 7: Delete a stop
        if created_stop_ids:
            response = requests.delete(f"{BACKEND_URL}/stops/{created_stop_ids[-1]}",
                                     headers=headers,
                                     timeout=10)
            
            if response.status_code == 200:
                log_test("Delete stop", "PASS", f"Deleted stop {created_stop_ids[-1]}")
                created_stop_ids.pop()  # Remove from list
            else:
                log_test("Delete stop", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
                return False
        
        return True
        
    except Exception as e:
        log_test("Stops CRUD operations", "FAIL", f"Exception: {str(e)}")
        return False

def test_delete_all_stops():
    """Test DELETE /api/stops endpoint that clears all stops for a user"""
    headers = {"Authorization": f"Bearer {TEST_SESSION_TOKEN}", "Content-Type": "application/json"}
    
    try:
        # Step 1: Create 3 test stops
        test_stops = [
            {
                "address": "Downtown Office, Brisbane QLD",
                "name": "Downtown Office",
                "latitude": -27.4698,
                "longitude": 153.0251,
                "priority": "high",
                "notes": "Main office location"
            },
            {
                "address": "Warehouse District, Brisbane QLD", 
                "name": "Warehouse",
                "latitude": -27.4710,
                "longitude": 153.0234,
                "priority": "medium",
                "notes": "Storage facility"
            },
            {
                "address": "Customer Site, Brisbane QLD",
                "name": "Customer Site",
                "latitude": -27.4685,
                "longitude": 153.0267,
                "priority": "low",
                "notes": "Client meeting location"
            }
        ]
        
        created_stops = []
        for i, stop_data in enumerate(test_stops):
            response = requests.post(f"{BACKEND_URL}/stops", 
                                   headers=headers, 
                                   json=stop_data, 
                                   timeout=10)
            
            if response.status_code == 200:
                stop = response.json()
                created_stops.append(stop)
                log_test(f"Create test stop {i+1}", "PASS", f"Created: {stop['name']}")
            else:
                log_test(f"Create test stop {i+1}", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
                return False
        
        if len(created_stops) != 3:
            log_test("Create test stops", "FAIL", f"Expected 3 stops, created {len(created_stops)}")
            return False
        
        # Step 2: Verify stops exist via GET /api/stops
        response = requests.get(f"{BACKEND_URL}/stops", headers=headers, timeout=10)
        
        if response.status_code == 200:
            stops_before = response.json()
            if len(stops_before) >= 3:
                log_test("Verify stops exist before deletion", "PASS", f"Found {len(stops_before)} stops")
            else:
                log_test("Verify stops exist before deletion", "FAIL", f"Expected at least 3 stops, found {len(stops_before)}")
                return False
        else:
            log_test("Verify stops exist before deletion", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Step 3: Call DELETE /api/stops to delete all stops
        response = requests.delete(f"{BACKEND_URL}/stops", headers=headers, timeout=10)
        
        if response.status_code == 200:
            delete_result = response.json()
            deleted_count = delete_result.get("deleted_count", 0)
            
            if deleted_count >= 3:
                log_test("DELETE /api/stops endpoint", "PASS", f"Deleted {deleted_count} stops")
            else:
                log_test("DELETE /api/stops endpoint", "FAIL", f"Expected to delete at least 3 stops, deleted {deleted_count}")
                return False
        else:
            log_test("DELETE /api/stops endpoint", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
        # Step 4: Verify all stops are deleted via GET /api/stops (should return empty array)
        response = requests.get(f"{BACKEND_URL}/stops", headers=headers, timeout=10)
        
        if response.status_code == 200:
            stops_after = response.json()
            if len(stops_after) == 0:
                log_test("Verify all stops deleted", "PASS", "All stops successfully deleted (empty array)")
                return True
            else:
                log_test("Verify all stops deleted", "FAIL", f"Expected 0 stops after deletion, found {len(stops_after)}")
                return False
        else:
            log_test("Verify all stops deleted", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
        
    except Exception as e:
        log_test("DELETE /api/stops endpoint test", "FAIL", f"Exception: {str(e)}")
        return False

def test_route_optimization():
    """Test LLM-powered route optimization"""
    headers = {"Authorization": f"Bearer {TEST_SESSION_TOKEN}"}
    
    try:
        response = requests.post(f"{BACKEND_URL}/optimize", headers=headers, timeout=30)
        
        if response.status_code == 200:
            data = response.json()
            if "reasoning" in data and "stops" in data:
                log_test("LLM Route Optimization", "PASS", f"Reasoning: {data.get('reasoning', 'N/A')}")
                if "total_distance_km" in data:
                    print(f"    Total distance: {data['total_distance_km']} km")
                return True
            else:
                log_test("LLM Route Optimization", "FAIL", f"Missing expected fields in response: {data}")
                return False
        else:
            log_test("LLM Route Optimization", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
    except Exception as e:
        log_test("LLM Route Optimization", "FAIL", f"Exception: {str(e)}")
        return False

def test_mapbox_directions():
    """Test Mapbox directions API"""
    try:
        # Test with coordinates from the stops we created
        coordinates = "-73.9855,40.7580;-73.9654,40.7829;-73.9857,40.7484"
        response = requests.get(f"{BACKEND_URL}/directions", 
                              params={"coordinates": coordinates}, 
                              timeout=15)
        
        if response.status_code == 200:
            data = response.json()
            if "distance" in data and "duration" in data and "geometry" in data:
                log_test("Mapbox Directions", "PASS", f"Distance: {data['distance']}m, Duration: {data['duration']}s")
                return True
            else:
                log_test("Mapbox Directions", "FAIL", f"Missing expected fields: {data}")
                return False
        else:
            log_test("Mapbox Directions", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
    except Exception as e:
        log_test("Mapbox Directions", "FAIL", f"Exception: {str(e)}")
        return False

def test_mapbox_geocoding():
    """Test Mapbox geocoding API"""
    try:
        response = requests.get(f"{BACKEND_URL}/geocode", 
                              params={"query": "Times Square New York"}, 
                              timeout=15)
        
        if response.status_code == 200:
            data = response.json()
            if isinstance(data, list) and len(data) > 0:
                log_test("Mapbox Geocoding", "PASS", f"Found {len(data)} results")
                return True
            else:
                log_test("Mapbox Geocoding", "FAIL", f"No results returned: {data}")
                return False
        else:
            log_test("Mapbox Geocoding", "FAIL", f"Status: {response.status_code}, Response: {response.text}")
            return False
    except Exception as e:
        log_test("Mapbox Geocoding", "FAIL", f"Exception: {str(e)}")
        return False

def main():
    """Run all backend tests"""
    print(f"{Colors.BOLD}Circuit Route Optimizer Backend API Tests{Colors.ENDC}")
    print(f"Testing against: {BACKEND_URL}")
    print(f"Session token: {TEST_SESSION_TOKEN}")
    print("=" * 60)
    
    tests = [
        ("Health Check", test_health_check),
        ("Authentication", test_auth_me),
        ("Unauthenticated Access", test_unauthenticated_access),
        ("Stops CRUD Operations", test_stops_crud),
        ("DELETE /api/stops Endpoint", test_delete_all_stops),
        ("LLM Route Optimization", test_route_optimization),
        ("Mapbox Directions", test_mapbox_directions),
        ("Mapbox Geocoding", test_mapbox_geocoding),
    ]
    
    passed = 0
    failed = 0
    
    for test_name, test_func in tests:
        print(f"\n{Colors.BLUE}Testing: {test_name}{Colors.ENDC}")
        try:
            if test_func():
                passed += 1
            else:
                failed += 1
        except Exception as e:
            log_test(test_name, "FAIL", f"Unexpected exception: {str(e)}")
            failed += 1
    
    print("\n" + "=" * 60)
    print(f"{Colors.BOLD}Test Summary:{Colors.ENDC}")
    print(f"{Colors.GREEN}Passed: {passed}{Colors.ENDC}")
    print(f"{Colors.RED}Failed: {failed}{Colors.ENDC}")
    
    if failed > 0:
        print(f"\n{Colors.RED}Some tests failed. Check the details above.{Colors.ENDC}")
        sys.exit(1)
    else:
        print(f"\n{Colors.GREEN}All tests passed!{Colors.ENDC}")
        sys.exit(0)

if __name__ == "__main__":
    main()