#!/bin/bash
# Ensure OSRM dependencies are installed
if ! ldconfig -p | grep -q libboost_program_options.so.1.74; then
    apt-get install -y libboost-program-options1.74.0 libboost-filesystem1.74.0 libboost-iostreams1.74.0 libboost-thread1.74.0 > /dev/null 2>&1
fi
