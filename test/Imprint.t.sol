// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {Test} from "forge-std/Test.sol";
import {ImprintFactory} from "../src/imprint/ImprintFactory.sol";
import {ImprintDecoder} from "../src/imprint/ImprintDecoder.sol";

contract ImprintTest is Test {
    ImprintFactory factory;
    address alice = address(0xA11CE);

    function setUp() public {
        factory = new ImprintFactory();
    }

    function _seed() internal pure returns (bytes memory seed) {
        seed = new bytes(1232);
        seed[0] = 0x4f;
        seed[1] = 0x50;
        seed[2] = 0x49;
        seed[3] = 0x4d;
        seed[4] = 0x01;
        seed[5] = 0x01;
        seed[6] = 0x08;
        seed[7] = 0x08;
        seed[8] = 0x0c;
        seed[9] = 0x10;
        seed[10] = 0x14;
        seed[11] = 0x08;
    }

    function test_registerStoresSeedAsStopPayload() public {
        vm.prank(alice);
        (uint256 id, address seedAddr) = factory.register("Seed one", keccak256("photo"), _seed());
        assertEq(id, 1);
        assertEq(factory.imprintCount(), 1);
        assertEq(factory.authorAt(1), alice);
        assertEq(factory.nameAt(1), "Seed one");
        assertEq(factory.sourceHashAt(1), keccak256("photo"));
        assertEq(factory.seedAt(1), seedAddr);
        assertEq(factory.seedBytes(1), _seed());
        assertEq(uint256(uint8(seedAddr.code[0])), 0);
        assertEq(seedAddr.code.length, _seed().length + 1);
    }

    function test_badMagicReverts() public {
        bytes memory seed = _seed();
        seed[0] = 0x00;
        vm.expectRevert(ImprintFactory.BadSeed.selector);
        factory.register("bad", bytes32(0), seed);
    }

    function test_tooBigReverts() public {
        bytes memory seed = new bytes(73729);
        seed[0] = 0x4f;
        seed[1] = 0x50;
        seed[2] = 0x49;
        seed[3] = 0x4d;
        seed[4] = 0x01;
        vm.expectRevert(ImprintFactory.BadSeed.selector);
        factory.register("big", bytes32(0), seed);
    }

    function test_registerSplitsPieces() public {
        bytes memory seed = new bytes(20000);
        seed[0] = 0x4f;
        seed[1] = 0x50;
        seed[2] = 0x49;
        seed[3] = 0x4d;
        seed[4] = 0x02;
        seed[5] = 0x09;
        seed[6] = 0x50;
        vm.prank(alice);
        (uint256 id, address seedAddr) = factory.register("Split", keccak256("p"), seed);
        assertEq(id, 1);
        assertEq(factory.pieceCount(1), 2);
        assertEq(factory.seedAt(1), seedAddr);
        assertEq(factory.pieceAt(1, 0), seedAddr);
        assertEq(factory.seedBytes(1), seed);
        assertEq(factory.pieceAt(1, 0).code.length, 18433);
        assertEq(factory.pieceAt(1, 1).code.length, 20000 - 18432 + 1);
    }

    function test_decoderSourceRoundTrip() public {
        bytes memory src = bytes("function decode(seed){return seed;}");
        ImprintDecoder decoder = new ImprintDecoder(src);
        assertEq(decoder.sourceHash(), keccak256(src));
        assertEq(decoder.source(), string(src));
        factory.setDecoder(address(decoder));
        assertEq(factory.decoder(), address(decoder));
    }

    function test_strangerCannotSetDecoder() public {
        vm.prank(alice);
        vm.expectRevert();
        factory.setDecoder(address(1));
    }

    function test_registerV2() public {
        bytes memory seed = _seed();
        seed[4] = 0x02;
        seed[5] = 0x08;
        seed[6] = 0x0c;
        vm.prank(alice);
        (uint256 id, address seedAddr) = factory.register("Seed two", keccak256("photo2"), seed);
        assertEq(id, 1);
        assertEq(factory.seedBytes(1), seed);
        assertEq(uint256(uint8(seedAddr.code[0])), 0);
        assertEq(seedAddr.code.length, seed.length + 1);
    }

    function test_badVersionReverts() public {
        bytes memory seed = _seed();
        seed[4] = 0x03;
        vm.expectRevert(ImprintFactory.BadSeed.selector);
        factory.register("ver", bytes32(0), seed);
    }

    function test_sameSeedCannotRegisterTwice() public {
        bytes memory seed = _seed();
        vm.prank(alice);
        (uint256 id,) = factory.register("First", keccak256("photo"), seed);
        assertEq(id, 1);
        assertEq(factory.idOfWork(keccak256(seed)), 1);
        vm.expectRevert(ImprintFactory.SeedTaken.selector);
        factory.register("Second", keccak256("other"), seed);
        bytes memory other = _seed();
        other[20] = 0x99;
        vm.prank(alice);
        (uint256 id2,) = factory.register("Other", keccak256("photo2"), other);
        assertEq(id2, 2);
    }

    function testFuzz_sameSeedAlwaysTaken(bytes32 salt) public {
        bytes memory seed = _seed();
        seed[20] = bytes1(uint8(uint256(salt)));
        seed[21] = bytes1(uint8(uint256(salt) >> 8));
        vm.prank(alice);
        factory.register("First", salt, seed);
        vm.expectRevert(ImprintFactory.SeedTaken.selector);
        factory.register("Again", keccak256(abi.encode(salt)), seed);
    }
}
